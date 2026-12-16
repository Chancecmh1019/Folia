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
                    if let text = ProcessInfo.processInfo.environment["FOLIA_INTERNAL_REMOTE_PORT"],
                       let port = Int(text), (1024...65535).contains(port) {
                        await runInternalRemoteSmoke(port: port)
                    }
                }
#endif
        }
    }
}

@MainActor
private final class LocalPlayer: NSObject, ObservableObject, AVAudioPlayerDelegate {
    @Published private(set) var filename: String?
    @Published private(set) var localTagTitle: String?
    var displayTitle: String? { localTagTitle ?? filename }
    private var tagTask: Task<Void, Never>?
    @Published private(set) var catalogArtist = ""
    @Published private(set) var catalogAlbum = ""
    @Published private(set) var playing = false
    @Published private(set) var duration: TimeInterval = 0
    @Published private(set) var position: TimeInterval = 0
    @Published var unavailable = false
    @Published var lyricsUnavailable = false
    @Published var remoteUnavailable = false
    @Published private(set) var lyrics = LrcTimeline()
    private var lyricsRequest = UUID()
    @Published private(set) var lyricTrackID = UUID()

    func seekToLyric(at index: Int, for trackID: UUID) {
        guard trackID == lyricTrackID, (0..<lyrics.cueCount).contains(index) else { return }
        let time = Double(lyrics.cueStart(at: index)) / 1_000
        guard time < duration, !lyrics.cueText(at: index).isEmpty else { return }
        seek(time)
    }

    var activeLyric: String { lyrics.text(atMilliseconds: Int((position * 1000).rounded(.down))) }

    func loadLyrics(_ url: URL) async {
        guard filename != nil else { return }
        let request = UUID()
        lyricsRequest = request
        do {
            let candidate = try await Task.detached(priority: .userInitiated) { try LrcTimeline.load(from: url) }.value
            guard lyricsRequest == request else { return }
            guard !candidate.isEmpty else { lyricsUnavailable = true; return }
            lyricTrackID = UUID()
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
    private var remotePlayer: AVPlayer?
    private var remoteLoader: RemoteAudioLoader?
    private var remoteObservers = [NSObjectProtocol]()
    private var remoteOpen = UUID()
    private var remotePlaybackID: UUID?
    private var remoteSeek: UUID?
    private var activeSession = false
    private var commandTargets: [(MPRemoteCommand, Any)] = []

    func open(_ url: URL) { openQueue([url]) }

    func openQueue(_ files: [URL]) {
        remoteOpen = UUID()
        var seen = Set<URL>()
        let selected = files.filter { $0.isFileURL && seen.insert($0).inserted }
        guard !selected.isEmpty, selected.count <= 200 else { unavailable = true; return }
        guard openTrack(selected[0]) else { return }
        queue = selected
        queueIndex = 0
    }

    func selectQueueItem(_ index: Int) {
        guard queue.indices.contains(index), index != queueIndex else { return }
        remoteOpen = UUID()
        let wasPlaying = playing
        let retained = !commandTargets.isEmpty
        guard openTrack(queue[index], retainingControls: retained) else { return }
        queueIndex = index
        if wasPlaying { play() }
        else if retained { updateNowPlaying() }
    }

    func skipQueue(_ direction: Int) {
        guard direction == -1 || direction == 1 else { return }
        selectQueueItem(queueIndex + direction)
    }

    private func openTrack(_ url: URL, retainingControls: Bool = false) -> Bool {
        let scoped = url.startAccessingSecurityScopedResource()
        do {
            let candidate = try AVAudioPlayer(contentsOf: url)
            guard candidate.duration.isFinite, candidate.duration > 0 else {
                if scoped { url.stopAccessingSecurityScopedResource() }
                unavailable = true
                return false
            }
            clearTrack(retainingControls: retainingControls)
            scopedURL = scoped ? url : nil
            audio = candidate
            candidate.delegate = self
            filename = url.lastPathComponent
            readLocalTags(url, for: candidate)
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

    private func readLocalTags(_ url: URL, for owner: AVAudioPlayer) {
        tagTask = Task { [weak self, weak owner] in
            // Hold an independent grant across metadata I/O; playback may close first.
            let scoped = url.startAccessingSecurityScopedResource()
            defer { if scoped { url.stopAccessingSecurityScopedResource() } }
            let asset = AVURLAsset(url: url)
            guard let tags = try? await asset.load(.commonMetadata), !Task.isCancelled else { return }
            func read(_ identifier: AVMetadataIdentifier) async -> String {
                guard let item = AVMetadataItem.metadataItems(from: tags, filteredByIdentifier: identifier).first,
                      let value = try? await item.load(.stringValue), value.utf16.count <= 512 else { return "" }
                return value.trimmingCharacters(in: .whitespacesAndNewlines)
            }
            let title = await read(.commonIdentifierTitle)
            let artist = await read(.commonIdentifierArtist)
            let album = await read(.commonIdentifierAlbumName)
            guard !Task.isCancelled, let self, let owner, self.audio === owner else { return }
            if !title.isEmpty { self.localTagTitle = title }
            self.catalogArtist = artist
            self.catalogAlbum = album
            self.updateNowPlaying()
        }
    }

    func openRemote(_ client: RemoteLibraryClient, track: RemoteLibraryClient.Track) async throws {
        let request = UUID()
        remoteOpen = request
        let first = try await client.window(for: track, offset: 0, expecting: nil)
        guard request == remoteOpen else { throw CancellationError() }
        try Task.checkCancellation()
        let candidate = try RemoteAudioLoader(client: client, track: track, initial: first)
        let asset = candidate.makeAsset()
        #if DEBUG && targetEnvironment(simulator)
        RemoteFixtureTrace.shared.add("start AVURLAsset validation")
        #endif
        do {
            let (playable, length) = try await asset.load(.isPlayable, .duration)
            #if DEBUG && targetEnvironment(simulator)
            RemoteFixtureTrace.shared.add("asset parsed playable=\(playable) finiteDuration=\(length.seconds.isFinite)")
            #endif
            try Task.checkCancellation()
            guard request == remoteOpen else { throw CancellationError() }
            let seconds = length.seconds
            guard playable, seconds.isFinite, seconds > 0 else { throw RemoteLibraryClient.Failure.unsupported }
            let item = AVPlayerItem(asset: asset)
            // A network failure before this point must not replace the local track.
            clearTrack()
            queue.removeAll()
            queueIndex = 0
            remoteLoader = candidate
            remotePlaybackID = request
            remotePlayer = AVPlayer(playerItem: item)
            filename = track.title
            catalogArtist = track.artist
            catalogAlbum = track.album
            duration = seconds
            position = 0
            unavailable = false
            let center = NotificationCenter.default
            remoteObservers = [
                center.addObserver(forName: .AVPlayerItemDidPlayToEndTime, object: item, queue: .main) {
                    [weak self] _ in Task { @MainActor in self?.finishRemote(request, failed: false) }
                },
                center.addObserver(forName: .AVPlayerItemFailedToPlayToEndTime, object: item, queue: .main) {
                    [weak self] _ in Task { @MainActor in self?.finishRemote(request, failed: true) }
                }
            ]
        } catch {
            #if DEBUG && targetEnvironment(simulator)
            RemoteFixtureTrace.shared.error(error, at: "asset validation")
            #endif
            candidate.close()
            if error is CancellationError { throw error }
            if let failure = error as? RemoteLibraryClient.Failure { throw failure }
            throw RemoteLibraryClient.Failure.invalidReply
        }
    }

    private func finishRemote(_ request: UUID, failed: Bool) {
        guard remotePlaybackID == request, remotePlayer != nil else { return }
        pause(releaseSession: true)
        if failed { remoteUnavailable = true }
        else {
            position = duration
            updateNowPlaying()
        }
    }

    func toggle() {
        if playing { pause() } else { play() }
    }

    func play() {
        guard !playing, audio != nil || remotePlayer != nil else { return }
        do {
            try AVAudioSession.sharedInstance().setCategory(.playback)
            try AVAudioSession.sharedInstance().setActive(true)
            activeSession = true
            if position >= duration { seek(0) }
            if let audio {
                guard audio.play() else {
                    pause(releaseSession: true)
                    unavailable = true
                    return
                }
            } else {
                remotePlayer?.play()
            }
            playing = true
            installRemoteCommands()
            updateNowPlaying()
        } catch {
            pause(releaseSession: true)
            if remotePlayer != nil { remoteUnavailable = true }
            else { unavailable = true }
        }
    }

    func pause(releaseSession: Bool = false) {
        if playing, let audio {
            audio.pause()
            position = audio.currentTime
        }
        if let remotePlayer {
            remotePlayer.pause()
            if playing && remoteSeek == nil {
                let seconds = remotePlayer.currentTime().seconds
                if seconds.isFinite { position = max(0, min(seconds, duration)) }
            }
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
        if let remote = remotePlayer {
            if remote.currentItem?.status == .failed {
                if playing, let request = remotePlaybackID { finishRemote(request, failed: true) }
                return
            }
            if playing, remoteSeek == nil, remote.timeControlStatus == .playing {
                let seconds = remote.currentTime().seconds
                if seconds.isFinite { position = max(0, min(seconds, duration)) }
            }
        }
    }

    func seek(_ value: TimeInterval) {
        guard value.isFinite, audio != nil || remotePlayer != nil else { return }
        position = max(0, min(value, duration))
        if let audio { audio.currentTime = position }
        if let remote = remotePlayer {
            let attempt = UUID()
            remoteSeek = attempt
            remote.seek(to: CMTime(seconds: position, preferredTimescale: 1000),
                        toleranceBefore: .zero, toleranceAfter: .zero) { [weak self] _ in
                Task { @MainActor in
                    if self?.remoteSeek == attempt { self?.remoteSeek = nil }
                }
            }
        }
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
        guard !commandTargets.isEmpty, let displayTitle else { return }
        let remote = MPRemoteCommandCenter.shared()
        remote.previousTrackCommand.isEnabled = queue.indices.contains(queueIndex - 1)
        remote.nextTrackCommand.isEnabled = queue.indices.contains(queueIndex + 1)
        var metadata: [String: Any] = [
            MPMediaItemPropertyTitle: displayTitle,
            MPMediaItemPropertyPlaybackDuration: duration,
            MPNowPlayingInfoPropertyElapsedPlaybackTime: position,
            MPNowPlayingInfoPropertyPlaybackRate: playing ? 1.0 : 0.0,
        ]
        if !catalogArtist.isEmpty { metadata[MPMediaItemPropertyArtist] = catalogArtist }
        if !catalogAlbum.isEmpty { metadata[MPMediaItemPropertyAlbumTitle] = catalogAlbum }
        MPNowPlayingInfoCenter.default().nowPlayingInfo = metadata
    }

    private func installRemoteCommands() {
        guard commandTargets.isEmpty else { return }
        let center = MPRemoteCommandCenter.shared()
        register(center.playCommand) { $0.play() }
        register(center.pauseCommand) { $0.pause() }
        register(center.togglePlayPauseCommand) { $0.toggle() }
        register(center.previousTrackCommand) { $0.skipQueue(-1) }
        register(center.nextTrackCommand) { $0.skipQueue(1) }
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
        remoteOpen = UUID()
        clearTrack()
        queue.removeAll()
        queueIndex = 0
    }

    private func clearTrack(retainingControls: Bool = false) {
        pause(releaseSession: !retainingControls)
        if !retainingControls && !commandTargets.isEmpty {
            for (command, token) in commandTargets {
                command.removeTarget(token)
                command.isEnabled = false
            }
            commandTargets.removeAll()
            MPNowPlayingInfoCenter.default().nowPlayingInfo = nil
        }
        lyrics = LrcTimeline()
        lyricTrackID = UUID()
        lyricsRequest = UUID()
        lyricsUnavailable = false
        audio?.delegate = nil
        audio?.stop()
        audio = nil
        for observer in remoteObservers { NotificationCenter.default.removeObserver(observer) }
        remoteObservers.removeAll()
        remotePlaybackID = nil
        remoteSeek = nil
        remotePlayer?.replaceCurrentItem(with: nil)
        remotePlayer = nil
        remoteLoader?.close()
        remoteLoader = nil
        remoteUnavailable = false
        scopedURL?.stopAccessingSecurityScopedResource()
        scopedURL = nil
        tagTask?.cancel()
        tagTask = nil
        filename = nil
        localTagTitle = nil
        catalogArtist = ""
        catalogAlbum = ""
        duration = 0
        position = 0
    }
}


#if DEBUG && targetEnvironment(simulator)
/// Test-fixture receipt: bounded stage names and AVFoundation numeric codes only.
private final class RemoteFixtureTrace: @unchecked Sendable {
    static let shared = RemoteFixtureTrace()
    private let enabled = ProcessInfo.processInfo.environment["FOLIA_INTERNAL_REMOTE_PORT"] != nil
    private let lock = NSLock()
    private var events = [String]()

    func add(_ event: String) {
        guard enabled else { return }
        lock.lock()
        defer { lock.unlock() }
        if events.count < 100 { events.append(event) }
    }

    func error(_ error: Error, at stage: String) {
        let native = error as NSError
        let frameworks = [AVFoundationErrorDomain, NSOSStatusErrorDomain, NSURLErrorDomain, NSCocoaErrorDomain]
        add("\(stage) \(frameworks.contains(native.domain) ? native.domain : "internal") \(native.code)")
        if let underlying = native.userInfo[NSUnderlyingErrorKey] as? NSError {
            add("\(stage)-underlying \(frameworks.contains(underlying.domain) ? underlying.domain : "internal") \(underlying.code)")
        }
    }

    func flush(_ target: URL) {
        lock.lock()
        let snapshot = events
        lock.unlock()
        if let data = try? JSONEncoder().encode(snapshot) { try? data.write(to: target, options: .atomic) }
    }
}
#endif

/// Native OpenSubsonic transport for a user-operated authorized library.
/// The key lives only in this session and in POST bodies to the chosen origin.
private final class RemoteLibraryClient: @unchecked Sendable {
    enum Failure: Error {
        case configuration, authentication, unsupported, rateLimit, network, invalidReply
    }

    struct Track: Sendable {
        let catalog: UUID
        let id: String
        let title: String
        let artist: String
        let album: String
        let seconds: Int
    }

    struct Playlist: Sendable {
        fileprivate let catalog: UUID
        let id: String
        let name: String
        let songCount: Int
    }

    struct PlaylistRows: Sendable {
        let tracks: [Track]
        let truncated: Bool
    }

    struct Window: Sendable {
        let bytes: Data
        let offset: Int64
        let total: Int64
        let mime: String
        let validator: String?
    }

    private final class NoRedirect: NSObject, URLSessionTaskDelegate, @unchecked Sendable {
        func urlSession(_ session: URLSession, task: URLSessionTask,
                        willPerformHTTPRedirection response: HTTPURLResponse,
                        newRequest request: URLRequest,
                        completionHandler: @escaping (URLRequest?) -> Void) {
            completionHandler(nil)
        }
    }

    static let windowSize = 128 * 1024
    private static let jsonLimit = 512 * 1024
    private let base: URLComponents
    private let apiKey: String
    private let catalog = UUID()
    private let session: URLSession

    init(address: String, apiKey: String) throws {
        guard address.count <= 2048,
              let url = URLComponents(string: address.trimmingCharacters(in: .whitespacesAndNewlines)),
              url.scheme?.lowercased() == "https", let host = url.host, !host.isEmpty,
              url.user == nil, url.password == nil, url.query == nil, url.fragment == nil,
              url.port.map({ (1...65535).contains($0) }) ?? true,
              !url.path.split(separator: "/", omittingEmptySubsequences: true).contains(where: { $0 == "." || $0 == ".." }),
              !apiKey.isEmpty, apiKey.utf8.count <= 240,
              apiKey.utf8.allSatisfy(Self.allowedFieldByte) else { throw Failure.configuration }
        base = url
        self.apiKey = apiKey
        let config = URLSessionConfiguration.ephemeral
        config.httpShouldSetCookies = false
        config.httpCookieStorage = nil
        config.urlCredentialStorage = nil
        config.urlCache = nil
        config.requestCachePolicy = .reloadIgnoringLocalAndRemoteCacheData
        config.timeoutIntervalForRequest = 10
        config.timeoutIntervalForResource = 16
        config.httpMaximumConnectionsPerHost = 2
        session = URLSession(configuration: config, delegate: NoRedirect(), delegateQueue: nil)
    }

    deinit { session.invalidateAndCancel() }

    func confirmSupport() async throws {
        let envelope = try await json(endpoint: "getOpenSubsonicExtensions", fields: nil)
        let extensions = (envelope["openSubsonicExtensions"] as? [[String: Any]]) ?? []
        let names = Set(extensions.prefix(64).compactMap { entry -> String? in
            guard (entry["versions"] as? [Int])?.prefix(10).contains(1) == true else { return nil }
            return entry["name"] as? String
        })
        guard names.isSuperset(of: ["apiKeyAuthentication", "formPost"]) else { throw Failure.unsupported }
    }

    func search(_ terms: String) async throws -> [Track] {
        let query = terms.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !query.isEmpty, query.count <= 200 else { throw Failure.configuration }
        let response = try await json(endpoint: "search3",
                                      fields: ["query": query, "songCount": "30", "artistCount": "0", "albumCount": "0"])
        guard let result = response["searchResult3"] as? [String: Any] else { throw Failure.invalidReply }
        return try parseTracks(in: result, key: "song", limit: 30)
    }

    func playlists() async throws -> [Playlist] {
        let envelope = try await json(endpoint: "getPlaylists", fields: [:])
        guard let response = envelope["playlists"] as? [String: Any] else { throw Failure.invalidReply }
        let rows = try Self.optionalRows(in: response, key: "playlist")
        let choices = rows.prefix(50).compactMap { row -> Playlist? in
            let id = Self.text(row["id"]), name = Self.text(row["name"])
            guard !id.isEmpty, !name.isEmpty else { return nil }
            return Playlist(catalog: catalog, id: id, name: name, songCount: max(0, row["songCount"] as? Int ?? 0))
        }
        guard rows.isEmpty || !choices.isEmpty else { throw Failure.invalidReply }
        return choices
    }

    func playlistTracks(for selected: Playlist) async throws -> PlaylistRows {
        guard selected.catalog == catalog else { throw Failure.configuration }
        let envelope = try await json(endpoint: "getPlaylist", fields: ["id": selected.id])
        guard let response = envelope["playlist"] as? [String: Any],
              Self.text(response["id"]) == selected.id else { throw Failure.invalidReply }
        let rows = try Self.optionalRows(in: response, key: "entry")
        return PlaylistRows(tracks: try parseTracks(rows, limit: 100), truncated: rows.count > 100)
    }

    private static func optionalRows(in result: [String: Any], key: String) throws -> [[String: Any]] {
        let value = result[key]
        if value == nil || value is NSNull { return [] }
        guard let rows = value as? [[String: Any]] else { throw Failure.invalidReply }
        return rows
    }

    private func parseTracks(in result: [String: Any], key: String, limit: Int) throws -> [Track] {
        try parseTracks(Self.optionalRows(in: result, key: key), limit: limit)
    }

    private func parseTracks(_ rows: [[String: Any]], limit: Int) throws -> [Track] {
        let tracks = rows.prefix(limit).compactMap { item -> Track? in
            guard item["isDir"] as? Bool != true, item["isVideo"] as? Bool != true else { return nil }
            let id = Self.text(item["id"])
            let title = Self.text(item["title"])
            guard !id.isEmpty, !title.isEmpty else { return nil }
            return Track(catalog: self.catalog, id: id, title: title,
                         artist: Self.text(item["artist"]), album: Self.text(item["album"]),
                         seconds: max(0, item["duration"] as? Int ?? 0))
        }
        guard rows.isEmpty || !tracks.isEmpty else { throw Failure.invalidReply }
        return tracks
    }

    func window(for track: Track, offset: Int64, expecting previous: Window?) async throws -> Window {
        guard track.catalog == catalog, (0...999_999_999_999).contains(offset) else {
            throw Failure.configuration
        }
        let requestedEnd = offset + Int64(Self.windowSize - 1)
        var request = try request(endpoint: "stream", fields: ["id": track.id, "format": "raw"])
        request.setValue("identity", forHTTPHeaderField: "Accept-Encoding")
        request.setValue("bytes=\(offset)-\(requestedEnd)", forHTTPHeaderField: "Range")
        if let validator = previous?.validator { request.setValue(validator, forHTTPHeaderField: "If-Range") }
        let (bytes, response) = try await open(request)
        guard response.statusCode == 206 else { bytes.task.cancel(); throw Failure.unsupported }
        let parts = response.value(forHTTPHeaderField: "Content-Range")?
            .split(whereSeparator: { $0 == " " || $0 == "-" || $0 == "/" }) ?? []
        guard let mime = response.mimeType?.lowercased(), mime.hasPrefix("audio/"),
              parts.count == 4, parts[0] == "bytes", let start = Int64(parts[1]), let last = Int64(parts[2]),
              let total = Int64(parts[3]), (1...999_999_999_999).contains(total),
              start == offset, last == min(total - 1, requestedEnd), last >= start,
              response.expectedContentLength == last - start + 1,
              previous.map({ $0.total == total && $0.mime == mime }) ?? true
        else { bytes.task.cancel(); throw Failure.invalidReply }
        let etag = response.value(forHTTPHeaderField: "ETag")
        let validator = etag.flatMap { $0.hasPrefix("W/") ? nil : $0 }
            ?? response.value(forHTTPHeaderField: "Last-Modified")
        guard validator.map({ !$0.contains("\r") && !$0.contains("\n") && $0.count <= 128 }) ?? true,
              previous?.validator == nil || previous?.validator == validator
        else { bytes.task.cancel(); throw Failure.invalidReply }
        let expected = Int(last - start + 1)
        let data = try await Self.collect(bytes, limit: expected)
        guard data.count == expected else { throw Failure.invalidReply }
        return Window(bytes: data, offset: start, total: total, mime: mime, validator: validator)
    }

    private func json(endpoint: String, fields: [String: String]?) async throws -> [String: Any] {
        let (body, response) = try await open(request(endpoint: endpoint, fields: fields))
        guard response.mimeType?.lowercased() == "application/json",
              response.expectedContentLength <= Int64(Self.jsonLimit)
        else { body.task.cancel(); throw Failure.invalidReply }
        let data = try await Self.collect(body, limit: Self.jsonLimit)
        let decoded = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any]
        guard let envelope = decoded?["subsonic-response"] as? [String: Any] else { throw Failure.invalidReply }
        guard envelope["status"] as? String == "ok" else {
            let code = (envelope["error"] as? [String: Any])?["code"] as? Int ?? 0
            if (40...44).contains(code) || code == 50 { throw Failure.authentication }
            throw Failure.invalidReply
        }
        return envelope
    }

    private func request(endpoint: String, fields: [String: String]?) throws -> URLRequest {
        var target = base
        if !target.path.hasSuffix("/") { target.path += "/" }
        target.path += "rest/" + endpoint
        if fields == nil { target.queryItems = [URLQueryItem(name: "f", value: "json")] }
        guard let url = target.url else { throw Failure.configuration }
        var request = URLRequest(url: url)
        request.setValue("no-store", forHTTPHeaderField: "Cache-Control")
        if var form = fields {
            request.httpMethod = "POST"
            form.merge(["apiKey": apiKey, "c": "Folia", "v": "1.16.1", "f": "json"]) { old, _ in old }
            request.httpBody = form.keys.sorted().map { key in
                "\(Self.encode(key))=\(Self.encode(form[key] ?? ""))"
            }.joined(separator: "&").data(using: .utf8)
            request.setValue("application/x-www-form-urlencoded", forHTTPHeaderField: "Content-Type")
        }
        return request
    }

    private func open(_ request: URLRequest) async throws -> (URLSession.AsyncBytes, HTTPURLResponse) {
        do {
            let (bytes, raw) = try await session.bytes(for: request)
            guard let response = raw as? HTTPURLResponse, response.url == request.url else {
                bytes.task.cancel()
                throw Failure.invalidReply
            }
            guard (200...299).contains(response.statusCode) else {
                bytes.task.cancel()
                switch response.statusCode {
                case 401, 403: throw Failure.authentication
                case 429: throw Failure.rateLimit
                default: throw Failure.network
                }
            }
            return (bytes, response)
        } catch let known as Failure {
            throw known
        } catch is CancellationError {
            throw CancellationError()
        } catch let cancelled as URLError where cancelled.code == .cancelled {
            throw CancellationError()
        } catch {
            throw Failure.network // Never forward sensitive provider text or errors.
        }
    }

    private static func collect(_ bytes: URLSession.AsyncBytes, limit: Int) async throws -> Data {
        var data = Data()
        data.reserveCapacity(min(limit, Self.windowSize))
        do {
            for try await byte in bytes {
                guard data.count < limit else {
                    bytes.task.cancel()
                    throw Failure.invalidReply
                }
                data.append(byte)
            }
        } catch let known as Failure {
            throw known
        } catch is CancellationError {
            throw CancellationError()
        } catch let cancelled as URLError where cancelled.code == .cancelled {
            throw CancellationError()
        } catch {
            throw Failure.network
        }
        return data
    }

    private static func text(_ value: Any?) -> String {
        let text = (value as? String)?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        return text.count <= 240 ? text : ""
    }

    private static func allowedFieldByte(_ byte: UInt8) -> Bool {
        (65...90).contains(byte) || (97...122).contains(byte) || (48...57).contains(byte) || byte == 45 || byte == 95
    }

    private static func encode(_ text: String) -> String {
        text.utf8.map { byte in
            if Self.allowedFieldByte(byte) || byte == 46 || byte == 126 {
                return String(UnicodeScalar(byte))
            }
            return String(format: "%%%02X", byte)
        }.joined()
    }
}


/// Keeps one verified cache window and delivers smaller bounded portions to AVFoundation.
private actor RemoteWindowCache {
    let client: RemoteLibraryClient
    let track: RemoteLibraryClient.Track
    private var cached: RemoteLibraryClient.Window
    private var invalidated = false

    init(client: RemoteLibraryClient, track: RemoteLibraryClient.Track, initial: RemoteLibraryClient.Window) {
        self.client = client
        self.track = track
        cached = initial
    }

    func bytes(at offset: Int64, before end: Int64) async throws -> Data {
        guard !invalidated, offset >= 0, offset < end, end <= cached.total else {
            throw RemoteLibraryClient.Failure.invalidReply
        }
        try Task.checkCancellation()
        if offset < cached.offset || offset >= cached.offset + Int64(cached.bytes.count) {
            let previous = cached
            do {
                let next = try await client.window(for: track, offset: offset, expecting: previous)
                try Task.checkCancellation()
                guard !invalidated, next.total == cached.total, next.mime == cached.mime,
                      cached.validator == nil || cached.validator == next.validator else {
                    throw RemoteLibraryClient.Failure.invalidReply
                }
                cached = next
            } catch is CancellationError {
                throw CancellationError()
            } catch {
                invalidated = true
                throw error
            }
        }
        let index = Int(offset - cached.offset)
        let count = min(Int(end - offset), cached.bytes.count - index)
        guard count > 0 else { throw RemoteLibraryClient.Failure.invalidReply }
        return cached.bytes.subdata(in: index ..< index + count)
    }
}

private final class RemoteAudioLoader: NSObject, AVAssetResourceLoaderDelegate, @unchecked Sendable {
    let queue = DispatchQueue(label: "app.folia.player.remote-audio")
    private let cache: RemoteWindowCache
    private let type: UTType
    private let total: Int64
    // Access only from the delegate queue.
    private var tasks = [ObjectIdentifier: Task<Void, Never>]()
    private var closed = false

    init(client: RemoteLibraryClient, track: RemoteLibraryClient.Track,
         initial: RemoteLibraryClient.Window) throws {
        let type: UTType?
        switch initial.mime {
        case "audio/wav", "audio/wave", "audio/x-wav": type = .wav
        case "audio/mpeg", "audio/mp3": type = .mp3
        default: type = UTType(mimeType: initial.mime)
        }
        guard let type, type.conforms(to: .audio) else { throw RemoteLibraryClient.Failure.unsupported }
        self.type = type
        total = initial.total
        cache = RemoteWindowCache(client: client, track: track, initial: initial)
    }

    func makeAsset() -> AVURLAsset {
        var components = URLComponents()
        components.scheme = "folia-audio"
        components.host = "session"
        let suffix = type.preferredFilenameExtension ?? "audio"
        components.path = "/\(UUID().uuidString).\(suffix)"
        // Scheme and host are immutable, and URLComponents escapes any suffix.
        guard let url = components.url else { preconditionFailure("Invalid internal media identifier") }
        let asset = AVURLAsset(url: url)
        asset.resourceLoader.setDelegate(self, queue: queue)
        return asset
    }

    func close() {
        queue.async { [self] in
            closed = true
            for task in tasks.values { task.cancel() }
            tasks.removeAll()
        }
    }

    func resourceLoader(_ loader: AVAssetResourceLoader,
                        didCancel request: AVAssetResourceLoadingRequest) {
        tasks.removeValue(forKey: ObjectIdentifier(request))?.cancel()
    }

    func resourceLoader(_ loader: AVAssetResourceLoader,
                        shouldWaitForLoadingOfRequestedResource request: AVAssetResourceLoadingRequest) -> Bool {
        guard !closed else { return false }
        if let info = request.contentInformationRequest {
            info.contentType = type.identifier
            info.isByteRangeAccessSupported = true
            info.contentLength = total
        }
        guard let data = request.dataRequest else {
            request.finishLoading()
            return true
        }
        let start = max(data.requestedOffset, data.currentOffset)
        let length = Int64(data.requestedLength)
        #if DEBUG && targetEnvironment(simulator)
        RemoteFixtureTrace.shared.add("loader window offset=\(start) length=\(length) all=\(data.requestsAllDataToEndOfResource) info=\(request.contentInformationRequest != nil)")
        #endif
        guard start >= 0, start <= total, length >= 0, length < Int64.max - start else {
            request.finishLoading(with: RemoteLibraryClient.Failure.invalidReply)
            return true
        }
        let end = data.requestsAllDataToEndOfResource ? total : min(total, data.requestedOffset + length)
        guard end >= start else {
            request.finishLoading(with: RemoteLibraryClient.Failure.invalidReply)
            return true
        }
        let identity = ObjectIdentifier(request)
        guard tasks[identity] == nil, tasks.count < 4 else {
            request.finishLoading(with: RemoteLibraryClient.Failure.network)
            return true
        }
        let task = Task { [weak self] in
            guard let self else { return }
            do {
                var offset = start
                while offset < end {
                    let bytes = try await cache.bytes(at: offset, before: end)
                    let accepted = await withCheckedContinuation { (resume: CheckedContinuation<Bool, Never>) in
                        self.queue.async {
                            guard !self.closed, self.tasks[identity] != nil, !request.isCancelled else {
                                resume.resume(returning: false)
                                return
                            }
                            data.respond(with: bytes)
                            #if DEBUG && targetEnvironment(simulator)
                            RemoteFixtureTrace.shared.add("loader responded bytes=\(bytes.count)")
                            #endif
                            resume.resume(returning: true)
                        }
                    }
                    if !accepted { throw CancellationError() }
                    offset += Int64(bytes.count)
                }
                finish(identity, request: request, error: nil)
            } catch {
                finish(identity, request: request, error: error)
            }
        }
        tasks[identity] = task
        return true
    }

    private func finish(_ identity: ObjectIdentifier, request: AVAssetResourceLoadingRequest, error: Error?) {
        queue.async { [self] in
            guard tasks.removeValue(forKey: identity) != nil, !closed, !request.isCancelled else { return }
            if let error {
                #if DEBUG && targetEnvironment(simulator)
                RemoteFixtureTrace.shared.error(error, at: "loader finish")
                #endif
                request.finishLoading(with: error)
            } else { request.finishLoading() }
        }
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

private struct RemoteLibrarySheet: View {
    @Environment(\.dismiss) private var dismiss
    @ObservedObject var player: LocalPlayer
    @State private var address = ""
    @State private var key = ""
    @State private var query = ""
    @State private var client: RemoteLibraryClient?
    @State private var catalog = [RemoteLibraryClient.Track]()
    @State private var playlists = [RemoteLibraryClient.Playlist]()
    @State private var activePlaylist: String?
    @State private var playlistLimited = false
    @State private var notice: LocalizedStringKey?
    @State private var operation: Task<Void, Never>?

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    Text("Connect to a Navidrome library you are allowed to use. Folia connects directly and does not save your API key.")
                        .foregroundStyle(.secondary)
                    TextField("Library server (https://…)", text: $address)
                        .keyboardType(.URL)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()
                        .accessibilityIdentifier("remote-address")
                    SecureField("Revocable Navidrome API key", text: $key)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()
                        .accessibilityIdentifier("remote-key")
                    TextField("Song title or artist", text: $query)
                        .accessibilityIdentifier("remote-query")
                        .onSubmit(search)
                    Button("Search the library", action: search)
                        .accessibilityIdentifier("remote-search")
                    Button("Browse library playlists", action: loadPlaylists)
                        .accessibilityIdentifier("remote-playlists")
                }.disabled(operation != nil)
                if let notice { Text(notice).foregroundStyle(.secondary).accessibilityIdentifier("remote-notice") }
                if let client, !playlists.isEmpty {
                    Section("Library playlists (up to 50)") {
                        ForEach(playlists.indices, id: \.self) { index in
                            let playlist = playlists[index]
                            Button { choosePlaylist(client, playlist) } label: { Text(verbatim: playlist.name) }
                                .accessibilityIdentifier("remote-playlist-\(index)")
                        }
                    }.disabled(operation != nil)
                }
                if let client, !catalog.isEmpty {
                    Section {
                        if playlistLimited { Text("Showing tracks from the first 100 playlist entries.") }

                        ForEach(catalog.indices, id: \.self) { index in
                            let track = catalog[index]
                            Button {
                                choose(client, track)
                            } label: {
                                VStack(alignment: .leading) {
                                    Text(verbatim: track.title)
                                    if !track.artist.isEmpty { Text(verbatim: track.artist).foregroundStyle(.secondary) }
                                    if !track.album.isEmpty { Text(verbatim: track.album).foregroundStyle(.secondary) }
                                }
                            }.accessibilityIdentifier("remote-result-\(index)")
                        }
                    } header: {
                        if let activePlaylist { Text(verbatim: activePlaylist) }
                        else { Text("Library search results") }
                    }.disabled(operation != nil)
                }
                if operation != nil { ProgressView("Loading library audio…") }
            }
            .navigationTitle("Navidrome library")
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }
            }
        }
        .onChange(of: address) { _, _ in
            client = nil
            catalog = []
            playlists = []
            activePlaylist = nil
            playlistLimited = false
            notice = nil
        }
        .onDisappear {
            operation?.cancel()
            key = ""
        }
    }

    private func search() {
        guard operation == nil else { return }
        let inputAddress = address
        let inputKey = key
        let terms = query
        let reusable = client
        key = ""
        notice = nil
        catalog = []
        playlists = []
        activePlaylist = nil
        playlistLimited = false
        operation = Task { @MainActor in
            defer { operation = nil }
            do {
                let session: RemoteLibraryClient
                if inputKey.isEmpty, let reusable {
                    session = reusable
                } else {
                    session = try RemoteLibraryClient(address: inputAddress, apiKey: inputKey)
                    try await session.confirmSupport()
                }
                let found = try await session.search(terms)
                try Task.checkCancellation()
                if found.isEmpty { notice = "No matching songs in this library." }
                client = session
                catalog = found
            } catch is CancellationError {
                return
            } catch {
                client = nil
                notice = remoteMessage(error)
            }
        }
    }

    private func loadPlaylists() {
        guard operation == nil else { return }
        let inputAddress = address
        let inputKey = key
        let reusable = client
        key = ""
        notice = nil
        catalog = []
        playlists = []
        activePlaylist = nil
        playlistLimited = false
        operation = Task { @MainActor in
            defer { operation = nil }
            do {
                let session: RemoteLibraryClient
                if inputKey.isEmpty, let reusable { session = reusable }
                else {
                    guard !inputAddress.isEmpty, !inputKey.isEmpty else {
                        notice = "Enter an HTTPS server and a valid API key."
                        return
                    }
                    session = try RemoteLibraryClient(address: inputAddress, apiKey: inputKey)
                    try await session.confirmSupport()
                }
                let found = try await session.playlists()
                try Task.checkCancellation()
                if found.isEmpty { notice = "This library has no available playlists." }
                client = session
                playlists = found
            } catch is CancellationError {
                return
            } catch {
                client = nil
                notice = remoteMessage(error)
            }
        }
    }

    private func choosePlaylist(_ client: RemoteLibraryClient, _ playlist: RemoteLibraryClient.Playlist) {
        guard operation == nil else { return }
        notice = nil
        catalog = []
        activePlaylist = nil
        playlistLimited = false
        operation = Task { @MainActor in
            defer { operation = nil }
            do {
                let result = try await client.playlistTracks(for: playlist)
                try Task.checkCancellation()
                if result.tracks.isEmpty { notice = "This playlist has no playable songs." }
                activePlaylist = playlist.name
                playlistLimited = result.truncated
                catalog = result.tracks
            } catch is CancellationError {
                return
            } catch {
                notice = remoteMessage(error)
            }
        }
    }

    private func choose(_ client: RemoteLibraryClient, _ track: RemoteLibraryClient.Track) {
        guard operation == nil else { return }
        notice = nil
        operation = Task { @MainActor in
            defer { operation = nil }
            do {
                try await player.openRemote(client, track: track)
                try Task.checkCancellation()
                dismiss()
            } catch is CancellationError {
                return
            } catch {
                notice = remoteMessage(error)
            }
        }
    }

    private func remoteMessage(_ error: Error) -> LocalizedStringKey {
        guard let failure = error as? RemoteLibraryClient.Failure else {
            return "Folia could not reach the library or read the audio."
        }
        switch failure {
        case .configuration: return "Enter an HTTPS server, a valid API key, and a search term."
        case .authentication: return "The server rejected the API key or does not permit this operation."
        case .unsupported: return "The library needs API key and form POST support, with byte ranges for original audio."
        case .rateLimit: return "The library is receiving too many requests. Wait before trying again."
        case .invalidReply: return "The library returned an unsupported catalog or audio response."
        case .network: return "Folia could not reach the library or read the audio."
        }
    }
}

private struct LocalPlayerView: View {
    @StateObject private var player = LocalPlayer()
    @State private var picker = false
    @State private var remoteSheet = false
    @State private var releaseNotes = false
    private struct LyricsSelection: Identifiable {
        let id: UUID
        let timeline: LrcTimeline
        let indices: [Int]
    }
    @State private var lyricsBrowser: LyricsSelection?
    @Environment(\.scenePhase) private var scenePhase
    private enum ImportPurpose: Equatable { case audio, lyrics, queue, savedPlaylist }
    @State private var playlistBusy = false
    @State private var playlistNotice: LocalizedStringKey?
    @State private var pendingPlaylistFiles: [URL] = []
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
                    if let name = player.displayTitle {
                        Text(name).accessibilityIdentifier("track-name")
                        if !player.catalogArtist.isEmpty {
                            Text(verbatim: player.catalogArtist).foregroundStyle(.secondary)
                                .accessibilityIdentifier("track-artist")
                        }
                        if !player.catalogAlbum.isEmpty {
                            Text(verbatim: player.catalogAlbum).foregroundStyle(.secondary)
                                .accessibilityIdentifier("track-album")
                        }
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
                            Button("Browse synchronized lyrics") {
                                let timeline = player.lyrics
                                let rows = (0..<timeline.cueCount).filter {
                                    !timeline.cueText(at: $0).isEmpty &&
                                        Double(timeline.cueStart(at: $0)) / 1_000 < player.duration
                                }
                                guard !rows.isEmpty else { return }
                                lyricsBrowser = LyricsSelection(id: player.lyricTrackID, timeline: timeline, indices: rows)
                            }
                                .accessibilityIdentifier("browse-lyrics")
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
                    Button("Choose files to save") {
                        pendingPlaylistFiles.removeAll()
                        presentPicker(.savedPlaylist)
                    }
                    .accessibilityIdentifier("replace-saved-playlist")
                    if !pendingPlaylistFiles.isEmpty {
                        Text("Review the selected files before replacing the saved playlist.")
                            .accessibilityIdentifier("review-saved-playlist")
                        Text(verbatim: pendingPlaylistFiles.map(\.lastPathComponent).joined(separator: "\n"))
                            .foregroundStyle(.secondary)
                        Button("Save playlist") {
                            let selected = pendingPlaylistFiles
                            pendingPlaylistFiles.removeAll()
                            savePlaylist(selected)
                        }
                        .accessibilityIdentifier("confirm-save-playlist")
                        Button("Cancel", role: .cancel) { pendingPlaylistFiles.removeAll() }
                            .accessibilityIdentifier("cancel-save-playlist")
                    }
                    Button("Clear saved playlist", role: .destructive) {
                        pendingPlaylistFiles.removeAll()
                        clearPlaylistPrompt = true
                    }
                        .accessibilityIdentifier("clear-saved-playlist")
                    if let playlistNotice {
                        Text(playlistNotice).foregroundStyle(.secondary)
                            .accessibilityIdentifier("saved-playlist-notice")
                    }
                }.disabled(playlistBusy)
                Section {
                    Button("Navidrome library") { remoteSheet = true }
                        .accessibilityIdentifier("remote-library")
                }
                if let version = Bundle.main.object(forInfoDictionaryKey: "FoliaDistributionVersion") as? String {
                    Button("Version updates") { releaseNotes = true }
                        .accessibilityIdentifier("version-updates")
                    Text(verbatim: "Folia \(version)").foregroundStyle(.secondary)
                        .accessibilityIdentifier("installed-version")
                }
            }
            .navigationTitle("Local music")
        }
        .sheet(item: $lyricsBrowser) { snapshot in
            let timeline = snapshot.timeline
            NavigationStack {
                List(snapshot.indices, id: \.self) { index in
                    Button {
                        player.seekToLyric(at: index, for: snapshot.id)
                        lyricsBrowser = nil
                    } label: {
                        HStack(alignment: .firstTextBaseline) {
                            Text(verbatim: format(Double(timeline.cueStart(at: index)) / 1_000))
                                .monospacedDigit().foregroundStyle(.secondary)
                            Text(verbatim: timeline.cueText(at: index))
                        }
                    }
                }
                .navigationTitle("Browse synchronized lyrics")
                .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Cancel") { lyricsBrowser = nil } } }
            }
        }
        .sheet(isPresented: $remoteSheet) { RemoteLibrarySheet(player: player) }
        .sheet(isPresented: $releaseNotes) {
            NavigationStack {
                List {
                    if let version = Bundle.main.object(forInfoDictionaryKey: "FoliaDistributionVersion") as? String {
                        Text(verbatim: "v\(version)").font(.headline)
                            .accessibilityIdentifier("version-notes-installed")
                        if version == "0.0.1" || version == "0.0.1-dev.1" {
                            Section {
                                Text("Open audio from your device, queue several tracks, and save one playlist to reopen after restarting Folia. Original audio files are not modified. Supported local audio files show the embedded title, artist, and album in the player and system media controls. Folia does not write to the source file. Android and iOS use the original Folia mark for their app icons.")
                            } header: {
                                Text("Local playback and saved playlists").accessibilityIdentifier("version-notes-topic-1")
                            }
                            Section {
                                Text("Open a separate LRC file for synchronized lyrics. Use system media controls to play, pause, and switch between tracks in the queue. Tap a lyric line to seek to that time without changing whether the track is playing.")
                            } header: {
                                Text("Synchronized lyrics and system controls").accessibilityIdentifier("version-notes-topic-2")
                            }
                            Section {
                                Text("Connect to a library you can access, search its catalog, and play supported original audio. Folia does not save the API key. Browse the playlists available to your authorized Navidrome account, then select a supported track to play. Folia reads playlists without modifying the server.")
                            } header: {
                                Text("Authorized Navidrome libraries").accessibilityIdentifier("version-notes-topic-3")
                            }
                            Section {
                                Text("Navidrome support does not include the desktop provider catalog or the desktop library editor.")
                            } header: {
                                Text("Mobile scope").accessibilityIdentifier("version-notes-topic-4")
                            }
                        } else {
                            Text("No release notes are bundled for this installed version.")
                        }
                    } else {
                        Text("No release notes are bundled for this installed version.")
                    }
                }
                .navigationTitle("Version updates")
                .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Close") { releaseNotes = false } } }
            }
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
                case .savedPlaylist:
                    if urls.count > SavedLocalPlaylist.limit {
                        playlistNotice = "Choose up to 32 audio files for the saved playlist."
                    } else if !urls.isEmpty {
                        playlistNotice = nil
                        pendingPlaylistFiles = urls
                    }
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
        .alert("Cannot play library audio", isPresented: $player.remoteUnavailable) {
            Button("OK", role: .cancel) {}
        } message: {
            Text("Folia could not reach the library or read the audio.")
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
    let lyricOwner = player.lyricTrackID
    player.seek(1)
    player.seekToLyric(at: -1, for: lyricOwner)
    player.seekToLyric(at: 1, for: UUID())
    checks["lyricJumpRejectsInvalidSelection"] = player.activeLyric == "繁體歌詞"
    player.seekToLyric(at: 1, for: lyricOwner)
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
    player.play()
    player.pause()
    let commands = MPRemoteCommandCenter.shared()
    let enabledAtStart = !commands.previousTrackCommand.isEnabled && commands.nextTrackCommand.isEnabled
    player.skipQueue(-1)
    let noWrapAtStart = player.queueIndex == 0
    player.skipQueue(1)
    let enabledAtEnd = commands.previousTrackCommand.isEnabled && !commands.nextTrackCommand.isEnabled
    let stayedPaused = player.queueIndex == 1 && player.filename == second.lastPathComponent && !player.playing
    player.skipQueue(1)
    let noWrapAtEnd = player.queueIndex == 1
    player.skipQueue(-1)
    checks["queueSystemControls"] = enabledAtStart && enabledAtEnd && noWrapAtStart && noWrapAtEnd
        && stayedPaused && player.queueIndex == 0 && !player.playing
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
    let tagged = directory.appendingPathComponent("FoliaLocalTags.m4a")
    player.open(tagged)
    player.play()
    player.pause()
    for _ in 0..<30 where player.displayTitle != "夜空" {
        try? await Task.sleep(for: .milliseconds(100))
    }
    let localTags = MPNowPlayingInfoCenter.default().nowPlayingInfo
    checks["embeddedTags"] = player.displayTitle == "夜空" && player.catalogArtist == "테스트"
        && player.catalogAlbum == "星の記録" && localTags?[MPMediaItemPropertyTitle] as? String == "夜空"
        && localTags?[MPMediaItemPropertyArtist] as? String == "테스트"
        && localTags?[MPMediaItemPropertyAlbumTitle] as? String == "星の記録"
    player.open(tagged)
    player.open(source)
    try? await Task.sleep(for: .milliseconds(300))
    checks["embeddedTagsCleared"] = player.displayTitle == source.lastPathComponent
        && player.catalogArtist.isEmpty && player.catalogAlbum.isEmpty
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

@MainActor
private func runInternalRemoteSmoke(port: Int) async {
    let output = FileManager.default.temporaryDirectory.appendingPathComponent("folia-remote-smoke.json")
    let player = LocalPlayer()
    defer { player.close() }
    var checks: [String: Bool] = [:]
    do {
        let address = "https://127.0.0.1:\(port)"
        let library = try RemoteLibraryClient(address: address + "/music", apiKey: "fixture-dev-key")
        try await library.confirmSupport()
        checks["capabilities"] = true
        let tracks = try await library.search("Native fixture")
        checks["search"] = tracks.count == 1 && tracks.first?.artist == "Folia CI"
        guard let track = tracks.first else { throw RemoteLibraryClient.Failure.invalidReply }
        let playlists = try await library.playlists()
        guard playlists.count == 2, playlists.first?.name == "Authorized fixture" else {
            throw RemoteLibraryClient.Failure.invalidReply
        }
        let playlist = try await library.playlistTracks(for: playlists[0])
        checks["playlistOrder"] = !playlist.truncated && playlist.tracks.map(\.id) == ["catalog-second", track.id, track.id]
        let emptyPlaylist = try await library.playlistTracks(for: playlists[1])
        checks["playlistEmpty"] = emptyPlaylist.tracks.isEmpty
        let unbound = try RemoteLibraryClient(address: address + "/music", apiKey: "fixture-dev-key")
        do { _ = try await unbound.playlistTracks(for: playlists[0]) }
        catch RemoteLibraryClient.Failure.configuration { checks["playlistSession"] = true }
        guard let selected = playlist.tracks.dropFirst().first else { throw RemoteLibraryClient.Failure.invalidReply }
        let denied = try RemoteLibraryClient(address: address + "/music", apiKey: "bad-fixture-key")
        do { _ = try await denied.search("Native fixture") }
        catch RemoteLibraryClient.Failure.authentication { checks["refused"] = true }
        do { _ = try await denied.playlists() }
        catch RemoteLibraryClient.Failure.authentication { checks["playlistRefused"] = true }
        let redirected = try RemoteLibraryClient(address: address + "/redirect", apiKey: "fixture-dev-key")
        do { _ = try await redirected.search("Native fixture") }
        catch RemoteLibraryClient.Failure.network { checks["redirectRefused"] = true }
        let start = try await library.window(for: track, offset: 0, expecting: nil)
        let seekWindow = try await library.window(for: track, offset: 230000, expecting: start)
        checks["audioRanges"] = start.total == 288044 && seekWindow.offset == 230000 &&
            start.bytes.prefix(4) == Data([82, 73, 70, 70]) && seekWindow.bytes.count == 58044
        // AVFoundation cancels speculative loads as the playback head changes.
        // A cancelled range must not invalidate otherwise reusable source bytes.
        let slow = try RemoteLibraryClient(address: address + "/slow-range", apiKey: "fixture-dev-key")
        let slowRows = try await slow.search("Native fixture")
        guard let slowTrack = slowRows.first else { throw RemoteLibraryClient.Failure.invalidReply }
        let slowFirst = try await slow.window(for: slowTrack, offset: 0, expecting: nil)
        let sample = RemoteWindowCache(client: slow, track: slowTrack, initial: slowFirst)
        let cancelledRead = Task { try await sample.bytes(at: 230000, before: 230064) }
        guard let started = URL(string: address + "/slow-started"),
              let release = URL(string: address + "/slow-release") else {
            cancelledRead.cancel()
            throw RemoteLibraryClient.Failure.configuration
        }
        var startedInFixture = false
        for _ in 0..<25 {
            let (probe, _) = try await URLSession.shared.data(from: started)
            if probe == Data("started".utf8) {
                startedInFixture = true
                break
            }
            try await Task.sleep(for: .milliseconds(100))
        }
        cancelledRead.cancel()
        do { _ = try await cancelledRead.value }
        catch is CancellationError { checks["rangeCancellation"] = true }
        let (released, _) = try await URLSession.shared.data(from: release)
        guard startedInFixture, released == Data("released".utf8) else {
            throw RemoteLibraryClient.Failure.invalidReply
        }
        let reopened = try await sample.bytes(at: 230000, before: 230064)
        checks["rangeRecovery"] = reopened.count == 64
        try await player.openRemote(library, track: selected)
        checks["nativeRemoteReady"] = player.filename == "Native fixture" &&
            player.duration >= 17.5 && player.duration <= 18.5 && !player.playing
        player.play()
        for _ in 0..<50 where player.position < 0.8 {
            try? await Task.sleep(for: .milliseconds(100))
            player.tick()
        }
        checks["nativeRemotePlay"] = player.playing && player.position >= 0.8
        let remoteMetadata = MPNowPlayingInfoCenter.default().nowPlayingInfo
        checks["nowPlayingCredits"] = player.catalogArtist == "Folia CI" && player.catalogAlbum == "Local"
            && remoteMetadata?[MPMediaItemPropertyArtist] as? String == "Folia CI"
            && remoteMetadata?[MPMediaItemPropertyAlbumTitle] as? String == "Local"
        player.seek(10.5)
        for _ in 0..<55 where player.position < 11 {
            try? await Task.sleep(for: .milliseconds(100))
            player.tick()
        }
        checks["nativeRemoteSeek"] = player.playing && player.position >= 11 && player.position < 17.5
        player.pause()
        let paused = player.position
        try? await Task.sleep(for: .milliseconds(400))
        player.tick()
        checks["nativeRemotePause"] = !player.playing && player.position == paused
        let local = FileManager.default.temporaryDirectory.appendingPathComponent("FoliaSmoke.wav")
        player.open(local)
        checks["localHandoff"] = player.filename == "FoliaSmoke.wav" && !player.playing
            && player.catalogArtist.isEmpty && player.catalogAlbum.isEmpty
        player.play()
        let localMetadata = MPNowPlayingInfoCenter.default().nowPlayingInfo
        checks["localCreditsCleared"] = localMetadata?[MPMediaItemPropertyTitle] as? String == "FoliaSmoke.wav"
            && localMetadata?[MPMediaItemPropertyArtist] == nil && localMetadata?[MPMediaItemPropertyAlbumTitle] == nil
    } catch {
        // Tests use generated audio and a throwaway credential; report only a typed phase.
        if let failure = error as? RemoteLibraryClient.Failure {
            let reason: String
            switch failure {
            case .configuration: reason = "configuration"
            case .authentication: reason = "authentication"
            case .unsupported: reason = "unsupported"
            case .rateLimit: reason = "rateLimit"
            case .network: reason = "network"
            case .invalidReply: reason = "invalidReply"
            }
            checks["failed_\(reason)"] = false
        } else { checks["failed_unclassified"] = false }
    }
    RemoteFixtureTrace.shared.flush(output.deletingLastPathComponent().appendingPathComponent("folia-remote-trace.json"))
    if let result = try? JSONEncoder().encode(checks) { try? result.write(to: output, options: .atomic) }
}

#endif
