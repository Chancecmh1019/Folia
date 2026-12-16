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
    private var scopedURL: URL?
    private var audio: AVAudioPlayer?
    private var activeSession = false
    private var commandTargets: [(MPRemoteCommand, Any)] = []

    func open(_ url: URL) {
        guard url.isFileURL else { unavailable = true; return }
        let scoped = url.startAccessingSecurityScopedResource()
        do {
            let candidate = try AVAudioPlayer(contentsOf: url)
            guard candidate.duration.isFinite, candidate.duration > 0 else {
                if scoped { url.stopAccessingSecurityScopedResource() }
                unavailable = true
                return
            }
            close()
            scopedURL = scoped ? url : nil
            audio = candidate
            candidate.delegate = self
            filename = url.lastPathComponent
            duration = candidate.duration
            position = 0
        } catch {
            if scoped { url.stopAccessingSecurityScopedResource() }
            unavailable = true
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

private struct LocalPlayerView: View {
    @StateObject private var player = LocalPlayer()
    @State private var picker = false
    @State private var choosingLyrics = false
    @State private var draftPosition: TimeInterval?
    @State private var editingPosition = false
    private let tick = Timer.publish(every: 0.25, on: .main, in: .common).autoconnect()

    var body: some View {
        NavigationStack {
            List {
                Section {
                    Button("Choose an audio file") { choosingLyrics = false; picker = true }
                        .accessibilityIdentifier("pick-audio")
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
                        Button("Choose an LRC file") { choosingLyrics = true; picker = true }
                            .accessibilityIdentifier("pick-lyrics")
                        if !player.lyrics.isEmpty {
                            Text(verbatim: player.activeLyric)
                                .accessibilityIdentifier("current-lyric")
                        }
                    } else {
                        Text("No track selected").foregroundStyle(.secondary)
                    }
                }
                if let version = Bundle.main.object(forInfoDictionaryKey: "FoliaDistributionVersion") as? String {
                    Text(verbatim: "Folia \(version)").foregroundStyle(.secondary)
                }
            }
            .navigationTitle("Local music")
        }
        .fileImporter(isPresented: $picker, allowedContentTypes: choosingLyrics ? [.data] : [.audio]) { result in
            switch result {
            case .success(let url):
                if choosingLyrics { Task { await player.loadLyrics(url) } }
                else { player.open(url) }
            case .failure(let error):
                let failure = error as NSError
                if failure.domain != NSCocoaErrorDomain || failure.code != NSUserCancelledError {
                    if choosingLyrics { player.lyricsUnavailable = true }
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
    player.close()
    checks["closed"] = player.filename == nil && !player.playing && player.lyrics.isEmpty
    checks["nowPlayingCleared"] = MPNowPlayingInfoCenter.default().nowPlayingInfo == nil
    do {
        let data = try JSONSerialization.data(withJSONObject: checks, options: [.sortedKeys])
        try data.write(to: receipt, options: [.atomic])
    } catch {
        NSLog("Folia simulator audio smoke could not write its receipt: %@", String(describing: error))
    }
}
#endif
