import AVFoundation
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
private final class LocalPlayer: ObservableObject {
    @Published private(set) var filename: String?
    @Published private(set) var playing = false
    @Published private(set) var duration: TimeInterval = 0
    @Published private(set) var position: TimeInterval = 0
    @Published var unavailable = false
    private var scopedURL: URL?
    private var audio: AVAudioPlayer?
    private var activeSession = false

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
            filename = url.lastPathComponent
            duration = candidate.duration
            position = 0
        } catch {
            if scoped { url.stopAccessingSecurityScopedResource() }
            unavailable = true
        }
    }

    func toggle() {
        guard let audio else { return }
        if playing { pause(); return }
        do {
            try AVAudioSession.sharedInstance().setCategory(.playback)
            try AVAudioSession.sharedInstance().setActive(true)
            activeSession = true
            if position >= duration { seek(0) }
            guard audio.play() else { pause(); unavailable = true; return }
            playing = true
        } catch {
            pause()
            unavailable = true
        }
    }

    func pause() {
        if playing, let audio {
            audio.pause()
            position = audio.currentTime
        }
        playing = false
        if activeSession {
            try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
            activeSession = false
        }
    }

    func tick() {
        guard playing, let audio else { return }
        if audio.isPlaying {
            position = audio.currentTime
        } else {
            pause()
            position = duration
        }
    }

    func seek(_ value: TimeInterval) {
        guard value.isFinite, let audio else { return }
        position = max(0, min(value, duration))
        audio.currentTime = position
    }

    func close() {
        pause()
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
    @Environment(\.scenePhase) private var phase
    @State private var picker = false
    @State private var draftPosition: TimeInterval?
    @State private var editingPosition = false
    private let tick = Timer.publish(every: 0.25, on: .main, in: .common).autoconnect()

    var body: some View {
        NavigationStack {
            List {
                Section {
                    Button("Choose an audio file") { picker = true }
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
        .fileImporter(isPresented: $picker, allowedContentTypes: [.audio]) { result in
            switch result {
            case .success(let url): player.open(url)
            case .failure(let error):
                let failure = error as NSError
                if failure.domain != NSCocoaErrorDomain || failure.code != NSUserCancelledError {
                    player.unavailable = true
                }
            }
        }
        .onReceive(tick) { _ in player.tick() }
        .onReceive(NotificationCenter.default.publisher(for: AVAudioSession.interruptionNotification)) { note in
            if note.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt == AVAudioSession.InterruptionType.began.rawValue {
                player.pause()
            }
        }
        .onReceive(NotificationCenter.default.publisher(for: AVAudioSession.routeChangeNotification)) { note in
            if note.userInfo?[AVAudioSessionRouteChangeReasonKey] as? UInt == AVAudioSession.RouteChangeReason.oldDeviceUnavailable.rawValue {
                player.pause()
            }
        }
        .onChange(of: phase) { _, value in if value != .active { player.pause() } }
        .onDisappear { player.close() }
        .alert("Cannot play this audio file", isPresented: $player.unavailable) {
            Button("OK", role: .cancel) {}
        } message: {
            Text("Choose an available audio file and try again.")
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
    try? await Task.sleep(for: .seconds(2))
    player.tick()
    let advanced = player.position
    checks["advanced"] = player.playing && advanced >= 0.5
    player.pause()
    let paused = player.position
    try? await Task.sleep(for: .milliseconds(500))
    player.tick()
    checks["paused"] = !player.playing && paused >= advanced && player.position == paused
    player.seek(10)
    player.toggle()
    try? await Task.sleep(for: .milliseconds(700))
    player.tick()
    checks["seekResumed"] = player.playing && player.position >= 10
    player.pause()
    player.open(directory.appendingPathComponent("nonexistent-test-file.wav"))
    checks["invalidSourcePreservedSelection"] = player.unavailable && player.filename == source.lastPathComponent
    player.close()
    checks["closed"] = player.filename == nil && !player.playing
    do {
        let data = try JSONSerialization.data(withJSONObject: checks, options: [.sortedKeys])
        try data.write(to: receipt, options: [.atomic])
    } catch {
        NSLog("Folia simulator audio smoke could not write its receipt: %@", String(describing: error))
    }
}
#endif
