import AVFoundation
import MediaPlayer
import SwiftUI
import UniformTypeIdentifiers

@main
struct FoliaApp: App {
    var body: some Scene {
        WindowGroup {
            LocalPlayerView()
#if DEBUG && targetEnvironment(simulator)
                .task {
                    if ProcessInfo.processInfo.environment["FOLIA_INTERNAL_AUDIO_SMOKE"] == "1" {
                        await runInternalAudioSmoke()
                    }
                }
#endif
        }
    }
}

@MainActor
private final class LocalPlayer: NSObject, ObservableObject, AVAudioPlayerDelegate {
    @Published private(set) var filename: String?
    @Published private(set) var playing = false
    @Published private(set) var duration: TimeInterval = 0
    @Published private(set) var position: TimeInterval = 0
    @Published var unavailable = false
    @Published var lyricsUnavailable = false
    @Published private(set) var lyrics = LrcTimeline()
    private var lyricsRequest = UUID()

    var activeLyric: String { lyrics.text(atMilliseconds: Int((position * 1000).rounded(.down))) }

    func loadLyrics(_ url: URL) async {
        guard filename != nil else { return }
        let request = UUID()
        lyricsRequest = request
        do {
            let candidate = try await Task.detached(priority: .userInitiated) { try LrcTimeline.load(from: url) }.value
            guard lyricsRequest == request else { return }
            guard !candidate.isEmpty else { lyricsUnavailable = true; return }
            lyrics = candidate
            lyricsUnavailable = false
        } catch {
            if lyricsRequest == request { lyricsUnavailable = true }
        }
    }
    @Published private(set) var queue: [URL] = []
    @Published private(set) var queueIndex = 0
    private var scopedURL: URL?
    private var audio: AVAudioPlayer?
    private var activeSession = false
    private var commandTargets: [(MPRemoteCommand, Any)] = []

    func open(_ url: URL) { openQueue([url]) }

    func openQueue(_ files: [URL]) {
        var seen = Set<URL>()
        let selected = files.filter { $0.isFileURL && seen.insert($0).inserted }
        guard !selected.isEmpty, selected.count <= 200 else { unavailable = true; return }
        guard openTrack(selected[0]) else { return }
        queue = selected
        queueIndex = 0
    }

    func selectQueueItem(_ index: Int) {
        guard queue.indices.contains(index), index != queueIndex else { return }
        let wasPlaying = playing
        guard openTrack(queue[index]) else { return }
        queueIndex = index
        if wasPlaying { play() }
    }

    private func openTrack(_ url: URL) -> Bool {
        let scoped = url.startAccessingSecurityScopedResource()
        do {
            let candidate = try AVAudioPlayer(contentsOf: url)
            guard candidate.duration.isFinite, candidate.duration > 0 else {
                if scoped { url.stopAccessingSecurityScopedResource() }
                unavailable = true
                return false
            }
            clearTrack()
            scopedURL = scoped ? url : nil
            audio = candidate
            candidate.delegate = self
            filename = url.lastPathComponent
            duration = candidate.duration
            position = 0
            unavailable = false
            return true
        } catch {
            if scoped { url.stopAccessingSecurityScopedResource() }
            unavailable = true
            return false
        }
    }

    func toggle() {
        if playing { pause() } else { play() }
    }

    func play() {
        guard !playing, let audio else { return }
        do {
            try AVAudioSession.sharedInstance().setCategory(.playback)
            try AVAudioSession.sharedInstance().setActive(true)
            activeSession = true
            if position >= duration { seek(0) }
            guard audio.play() else {
                pause(releaseSession: true)
                unavailable = true
                return
            }
            playing = true
            installRemoteCommands()
            updateNowPlaying()
        } catch {
            pause(releaseSession: true)
            unavailable = true
        }
    }

    func pause(releaseSession: Bool = false) {
        if playing, let audio {
            audio.pause()
            position = audio.currentTime
        }
        playing = false
        updateNowPlaying()
        if releaseSession && activeSession {
            try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
            activeSession = false
        }
    }

    func tick() {
        if playing, let audio, audio.isPlaying { position = audio.currentTime }
    }

    func seek(_ value: TimeInterval) {
        guard value.isFinite, let audio else { return }
        position = max(0, min(value, duration))
        audio.currentTime = position
        updateNowPlaying()
    }

    nonisolated func audioPlayerDidFinishPlaying(_ player: AVAudioPlayer, successfully flag: Bool) {
        let finishedPlayer = ObjectIdentifier(player)
        Task { @MainActor [weak self] in
            guard let self, let audio = self.audio, ObjectIdentifier(audio) == finishedPlayer else { return }
            if flag, self.queue.indices.contains(self.queueIndex + 1) {
                let nextIndex = self.queueIndex + 1
                self.selectQueueItem(nextIndex)
                if self.queueIndex == nextIndex { return }
            }
            self.playing = false
            self.position = flag ? self.duration : audio.currentTime
            self.pause(releaseSession: true)
            if !flag { self.unavailable = true }
        }
    }

    private func updateNowPlaying() {
        guard !commandTargets.isEmpty, let filename else { return }
        MPNowPlayingInfoCenter.default().nowPlayingInfo = [
            MPMediaItemPropertyTitle: filename,
            MPMediaItemPropertyPlaybackDuration: duration,
            MPNowPlayingInfoPropertyElapsedPlaybackTime: position,
            MPNowPlayingInfoPropertyPlaybackRate: playing ? 1.0 : 0.0,
        ]
    }

    private func installRemoteCommands() {
        guard commandTargets.isEmpty else { return }
        let center = MPRemoteCommandCenter.shared()
        register(center.playCommand) { $0.play() }
        register(center.pauseCommand) { $0.pause() }
        register(center.togglePlayPauseCommand) { $0.toggle() }
        let command = center.changePlaybackPositionCommand
        command.isEnabled = true
        let token = command.addTarget { [weak self] event in
            guard let event = event as? MPChangePlaybackPositionCommandEvent, event.positionTime.isFinite else {
                return .commandFailed
            }
            let time = event.positionTime
            Task { @MainActor [weak self] in self?.seek(time) }
            return .success
        }
        commandTargets.append((command, token))
    }

    private func register(_ command: MPRemoteCommand, action: @escaping @MainActor (LocalPlayer) -> Void) {
        command.isEnabled = true
        let token = command.addTarget { [weak self] _ in
            Task { @MainActor [weak self] in
                if let self { action(self) }
            }
            return .success
        }
        commandTargets.append((command, token))
    }

    func close() {
        clearTrack()
        queue.removeAll()
        queueIndex = 0
    }

    private func clearTrack() {
        pause(releaseSession: true)
        if !commandTargets.isEmpty {
            for (command, token) in commandTargets {
                command.removeTarget(token)
                command.isEnabled = false
            }
            commandTargets.removeAll()
            MPNowPlayingInfoCenter.default().nowPlayingInfo = nil
        }
        lyrics = LrcTimeline()
        lyricsRequest = UUID()
        lyricsUnavailable = false
        audio?.delegate = nil
        audio?.stop()
        audio = nil
        scopedURL?.stopAccessingSecurityScopedResource()
        scopedURL = nil
        filename = nil
        duration = 0
        position = 0
    }
}

/// App-private bookmarks for one explicitly saved, on-device playlist.
/// External audio is only read; this never copies or edits the original files.
private actor SavedLocalPlaylist {
    static let shared = SavedLocalPlaylist()
    static let limit = 32
    private static let maxBookmarkSize = 64 * 1024
    private static let maxRecordSize = 3 * 1024 * 1024

    struct Snapshot: Sendable {
        let available: [URL]
        let missing: Int
    }

    private enum Failure: Error {
        case invalidSelection, invalidRecord, unavailable
    }

    func replace(with urls: [URL]) throws {
        guard !urls.isEmpty, urls.count <= Self.limit, urls.allSatisfy(\.isFileURL) else {
            throw Failure.invalidSelection
        }
        var seen = Set<URL>()
        let selected = urls.filter { seen.insert($0.standardizedFileURL).inserted }
        let bookmarks = try selected.map { url in
            try Self.withAccess(to: url) {
                // On iOS, the picker has already supplied security-scoped access.
                // Do not use the macOS-only URL bookmark scope option.
                let bookmark = try url.bookmarkData(options: [], includingResourceValuesForKeys: nil, relativeTo: nil)
                guard !bookmark.isEmpty, bookmark.count <= Self.maxBookmarkSize else {
                    throw Failure.invalidRecord
                }
                return bookmark
            }
        }
        try write(bookmarks)
    }

    func load() throws -> Snapshot {
        let stored = try read()
        var available = [URL]()
        for bookmark in stored {
            do {
                var stale = false
                let url = try URL(resolvingBookmarkData: bookmark, options: [.withoutUI],
                                  relativeTo: nil, bookmarkDataIsStale: &stale)
                guard url.isFileURL, !stale else { continue }
                try Self.withAccess(to: url) {
                    let coordinator = NSFileCoordinator(filePresenter: nil)
                    var coordinationError: NSError?
                    var readable = false
                    coordinator.coordinate(readingItemAt: url, options: [.withoutChanges],
                                           error: &coordinationError) { resolved in
                        if let handle = try? FileHandle(forReadingFrom: resolved) {
                            try? handle.close()
                            readable = true
                        }
                    }
                    if let coordinationError { throw coordinationError }
                    guard readable else { throw Failure.unavailable }
                }
                // Preserve the scoped URL returned on resolution. The player owns
                // a separate balanced scope for the actual playback lifetime.
                available.append(url)
            } catch {
                continue
            }
        }
        return Snapshot(available: available, missing: stored.count - available.count)
    }

    func clear() throws { try write([]) }

    private func storage() throws -> URL {
        let folder = try FileManager.default.url(for: .applicationSupportDirectory, in: .userDomainMask,
                                                 appropriateFor: nil, create: true)
            .appendingPathComponent("LocalPlaylist", isDirectory: true)
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        var localFolder = folder
        var values = URLResourceValues()
        values.isExcludedFromBackup = true
        try localFolder.setResourceValues(values)
        return folder.appendingPathComponent("playlist-v1.plist")
    }

    private func read() throws -> [Data] {
        let file = try storage()
        let handle: FileHandle
        do {
            handle = try FileHandle(forReadingFrom: file)
        } catch let error as NSError where error.domain == NSCocoaErrorDomain &&
                        (error.code == NSFileReadNoSuchFileError || error.code == NSFileNoSuchFileError) {
            return []
        }
        defer { try? handle.close() }
        guard let bytes = try handle.read(upToCount: Self.maxRecordSize + 1),
              bytes.count <= Self.maxRecordSize else { throw Failure.invalidRecord }
        let bookmarks = try PropertyListDecoder().decode([Data].self, from: bytes)
        guard bookmarks.count <= Self.limit,
              bookmarks.allSatisfy({ !$0.isEmpty && $0.count <= Self.maxBookmarkSize }) else {
            throw Failure.invalidRecord
        }
        return bookmarks
    }

    private func write(_ bookmarks: [Data]) throws {
        let bytes = try PropertyListEncoder().encode(bookmarks)
        guard bytes.count <= Self.maxRecordSize else { throw Failure.invalidRecord }
        try bytes.write(to: storage(), options: [.atomic, .completeFileProtection])
    }

    private static func withAccess<T>(to url: URL, _ read: () throws -> T) rethrows -> T {
        let scoped = url.startAccessingSecurityScopedResource()
        defer { if scoped { url.stopAccessingSecurityScopedResource() } }
        return try read()
    }
}

private struct LocalPlayerView: View {
    @StateObject private var player = LocalPlayer()
    @State private var picker = false
    @Environment(\.scenePhase) private var scenePhase
    private enum ImportPurpose: Equatable { case audio, lyrics, queue, savedPlaylist }
    @State private var playlistBusy = false
    @State private var playlistNotice: LocalizedStringKey?
    @State private var replacePlaylistPrompt = false
    @State private var clearPlaylistPrompt = false
    @State private var selectionEpoch = UUID()
    @State private var purpose = ImportPurpose.audio
    @State private var draftPosition: TimeInterval?
    @State private var editingPosition = false
    private let tick = Timer.publish(every: 0.25, on: .main, in: .common).autoconnect()

    var body: some View {
        NavigationStack {
            List {
                Section {
                    Button("Choose an audio file") { presentPicker(.audio) }
                        .accessibilityIdentifier("pick-audio")
                    Button("Choose files for the queue") { presentPicker(.queue) }
                        .accessibilityIdentifier("pick-queue")
                    if let name = player.filename {
                        Text(name).accessibilityIdentifier("track-name")
                        Slider(
                            value: Binding(get: { draftPosition ?? player.position }, set: { value in
                                if editingPosition { draftPosition = value }
                                else { player.seek(value) }
                            }),
                            in: 0...max(1, player.duration),
                            onEditingChanged: { editing in
                                editingPosition = editing
                                if !editing, let value = draftPosition {
                                    player.seek(value)
                                    draftPosition = nil
                                }
                            }
                        ).accessibilityLabel("Playback position")
                        Text(verbatim: "\(format(draftPosition ?? player.position)) / \(format(player.duration))")
                            .monospacedDigit()
                            .accessibilityIdentifier("playback-clock")
                        Button {
                            player.toggle()
                        } label: {
                            if player.playing { Label("Pause", systemImage: "pause.fill") }
                            else { Label("Play", systemImage: "play.fill") }
                        }.accessibilityIdentifier("playback-toggle")
                        Button("Choose an LRC file") { presentPicker(.lyrics) }
                            .accessibilityIdentifier("pick-lyrics")
                        if !player.lyrics.isEmpty {
                            Text(verbatim: player.activeLyric)
                                .accessibilityIdentifier("current-lyric")
                        }
                    } else {
                        Text("No track selected").foregroundStyle(.secondary)
                    }
                }
                if player.queue.count > 1 {
                    Section("Play queue") {
                        ForEach(player.queue.indices, id: \.self) { index in
                            Button {
                                player.selectQueueItem(index)
                            } label: {
                                HStack {
                                    if index == player.queueIndex {
                                        Image(systemName: "speaker.fill").accessibilityHidden(true)
                                    }
                                    Text(verbatim: player.queue[index].lastPathComponent)
                                }
                            }
                            .accessibilityAddTraits(index == player.queueIndex ? .isSelected : [])
                        }
                    }
                }
                Section("Saved local playlist") {
                    Button("Open saved playlist", action: openSavedPlaylist)
                        .accessibilityIdentifier("open-saved-playlist")
                    Button("Choose files to save") { replacePlaylistPrompt = true }
                        .accessibilityIdentifier("replace-saved-playlist")
                    Button("Clear saved playlist", role: .destructive) { clearPlaylistPrompt = true }
                        .accessibilityIdentifier("clear-saved-playlist")
                    if let playlistNotice {
                        Text(playlistNotice).foregroundStyle(.secondary)
                            .accessibilityIdentifier("saved-playlist-notice")
                    }
                }.disabled(playlistBusy)
                if let version = Bundle.main.object(forInfoDictionaryKey: "FoliaDistributionVersion") as? String {
                    Text(verbatim: "Folia \(version)").foregroundStyle(.secondary)
                }
            }
            .navigationTitle("Local music")
        }
        .confirmationDialog("Choose files to save", isPresented: $replacePlaylistPrompt, titleVisibility: .visible) {
            Button("Choose audio files") { presentPicker(.savedPlaylist) }
            Button("Cancel", role: .cancel) {}
        } message: {
            Text("Choose up to 32 audio files. Folia stores references on this device and does not modify the originals.")
        }
        .confirmationDialog("Clear saved playlist", isPresented: $clearPlaylistPrompt, titleVisibility: .visible) {
            Button("Clear playlist", role: .destructive) { clearSavedPlaylist() }
            Button("Cancel", role: .cancel) {}
        } message: {
            Text("Remove the saved playlist? Your audio files will not be deleted.")
        }
        .fileImporter(isPresented: $picker, allowedContentTypes: purpose == .lyrics ? [.data] : [.audio],
                      allowsMultipleSelection: purpose == .queue || purpose == .savedPlaylist) { result in
            switch result {
            case .success(let urls):
                switch purpose {
                case .audio: if let url = urls.first { player.open(url) }
                case .lyrics: if let url = urls.first { Task { await player.loadLyrics(url) } }
                case .queue: player.openQueue(urls)
                case .savedPlaylist: savePlaylist(urls)
                }
            case .failure(let error):
                let failure = error as NSError
                if failure.domain != NSCocoaErrorDomain || failure.code != NSUserCancelledError {
                    if purpose == .lyrics { player.lyricsUnavailable = true }
                    else if purpose == .savedPlaylist { playlistNotice = "Folia could not complete the playlist operation." }
                    else { player.unavailable = true }
                }
            }
        }
        .onReceive(tick) { _ in player.tick() }
        .onReceive(NotificationCenter.default.publisher(for: AVAudioSession.interruptionNotification)) { note in
            if note.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt == AVAudioSession.InterruptionType.began.rawValue {
                player.pause(releaseSession: true)
            }
        }
        .onReceive(NotificationCenter.default.publisher(for: AVAudioSession.routeChangeNotification)) { note in
            if note.userInfo?[AVAudioSessionRouteChangeReasonKey] as? UInt == AVAudioSession.RouteChangeReason.oldDeviceUnavailable.rawValue {
                player.pause()
            }
        }
        .onDisappear { player.close() }
        .alert("Cannot play this audio file", isPresented: $player.unavailable) {
            Button("OK", role: .cancel) {}
        } message: {
            Text("Choose an available audio file and try again.")
        }
        .alert("Cannot load synchronized lyrics", isPresented: $player.lyricsUnavailable) {
            Button("OK", role: .cancel) {}
        } message: {
            Text("Choose a UTF-8 LRC file with line timestamps.")
        }
    }

    private func presentPicker(_ newPurpose: ImportPurpose) {
        if newPurpose == .audio || newPurpose == .queue { selectionEpoch = UUID() }
        purpose = newPurpose
        picker = true
    }

    private func openSavedPlaylist() {
        guard !playlistBusy else { return }
        let request = UUID()
        selectionEpoch = request
        playlistBusy = true
        playlistNotice = nil
        Task { @MainActor in
            defer { playlistBusy = false }
            do {
                let snapshot = try await SavedLocalPlaylist.shared.load()
                guard scenePhase == .active, selectionEpoch == request else { return }
                if !snapshot.available.isEmpty { player.openQueue(snapshot.available) }
                if snapshot.missing > 0 {
                    playlistNotice = "Some saved files are unavailable. Choose the files again to restore access."
                } else if snapshot.available.isEmpty {
                    playlistNotice = "There is no saved local playlist yet."
                }
            } catch {
                playlistNotice = "Folia could not complete the playlist operation."
            }
        }
    }

    private func savePlaylist(_ urls: [URL]) {
        guard !playlistBusy, !urls.isEmpty else { return }
        guard urls.count <= SavedLocalPlaylist.limit else {
            playlistNotice = "Choose up to 32 audio files for the saved playlist."
            return
        }
        playlistBusy = true
        playlistNotice = nil
        Task { @MainActor in
            defer { playlistBusy = false }
            do {
                try await SavedLocalPlaylist.shared.replace(with: urls)
                playlistNotice = "Local playlist saved on this device."
            } catch {
                playlistNotice = "Folia could not complete the playlist operation."
            }
        }
    }

    private func clearSavedPlaylist() {
        guard !playlistBusy else { return }
        playlistBusy = true
        playlistNotice = nil
        Task { @MainActor in
            defer { playlistBusy = false }
            do {
                try await SavedLocalPlaylist.shared.clear()
                playlistNotice = "Saved playlist cleared."
            } catch {
                playlistNotice = "Folia could not complete the playlist operation."
            }
        }
    }

    private func format(_ time: TimeInterval) -> String {
        let total = Int(max(time, 0))
        return String(format: "%d:%02d", total / 60, total % 60)
    }
}


#if DEBUG && targetEnvironment(simulator)
// Simulator-only instrumentation. Does not alter the shipping player or the document picker.
@MainActor
private func runInternalAudioSmoke() async {
    let player = LocalPlayer()
    defer { player.close() }
    let directory = FileManager.default.temporaryDirectory
    let source = directory.appendingPathComponent("FoliaSmoke.wav")
    let receipt = directory.appendingPathComponent("folia-audio-smoke.json")
    var checks = [String: Bool]()

    player.open(source)
    checks["opened"] = player.filename == source.lastPathComponent && player.duration > 15 && !player.unavailable
    player.toggle()
    checks["playing"] = player.playing
    checks["nowPlayingStarted"] = (MPNowPlayingInfoCenter.default().nowPlayingInfo?[MPNowPlayingInfoPropertyPlaybackRate] as? Double) == 1
    try? await Task.sleep(for: .seconds(2))
    player.tick()
    let advanced = player.position
    checks["advanced"] = player.playing && advanced >= 0.5
    player.pause()
    let paused = player.position
    checks["nowPlayingPaused"] = (MPNowPlayingInfoCenter.default().nowPlayingInfo?[MPNowPlayingInfoPropertyPlaybackRate] as? Double) == 0
    try? await Task.sleep(for: .milliseconds(500))
    player.tick()
    checks["paused"] = !player.playing && paused >= advanced && player.position == paused
    let lyricsSource = directory.appendingPathComponent("FoliaSmoke.lrc")
    await player.loadLyrics(lyricsSource)
    player.seek(10)
    checks["lyricSeekForward"] = player.activeLyric == "한국어"
    player.seek(1)
    checks["lyricSeekBackward"] = player.activeLyric == "繁體歌詞"
    await player.loadLyrics(directory.appendingPathComponent("missing.lrc"))
    checks["invalidLyricsPreserved"] = player.lyricsUnavailable && player.activeLyric == "繁體歌詞"
    player.seek(10)
    player.toggle()
    try? await Task.sleep(for: .milliseconds(700))
    player.tick()
    checks["seekResumed"] = player.playing && player.position >= 10
    player.pause()
    player.open(directory.appendingPathComponent("nonexistent-test-file.wav"))
    checks["invalidSourcePreservedSelection"] = player.unavailable && player.filename == source.lastPathComponent
    let second = directory.appendingPathComponent("FoliaSmokeSecond.wav")
    player.openQueue([source, source, second])
    checks["queueReady"] = player.queue.count == 2 && player.queueIndex == 0 && !player.playing
    player.openQueue([directory.appendingPathComponent("missing-queue-track.wav")])
    checks["queueInvalidPreserved"] = player.queue.count == 2 && player.queueIndex == 0 && player.filename == source.lastPathComponent
    player.selectQueueItem(1)
    checks["queueSelection"] = player.queueIndex == 1 && player.filename == second.lastPathComponent && !player.playing
    player.selectQueueItem(0)
    player.seek(max(0, player.duration - 0.25))
    player.play()
    for _ in 0..<30 where player.queueIndex == 0 {
        try? await Task.sleep(for: .milliseconds(100))
    }
    checks["queueAutoAdvance"] = player.queueIndex == 1 && player.filename == second.lastPathComponent && player.playing
    player.close()
    checks["closed"] = player.filename == nil && !player.playing && player.lyrics.isEmpty && player.queue.isEmpty
    checks["nowPlayingCleared"] = MPNowPlayingInfoCenter.default().nowPlayingInfo == nil
    do {
        let data = try JSONSerialization.data(withJSONObject: checks, options: [.sortedKeys])
        try data.write(to: receipt, options: [.atomic])
    } catch {
        NSLog("Folia simulator audio smoke could not write its receipt: %@", String(describing: error))
    }
}
#endif
