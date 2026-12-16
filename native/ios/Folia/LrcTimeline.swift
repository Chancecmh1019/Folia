import Foundation

/// Line-synchronized LRC. Matches the native Android Folia importer:
/// leading stamps only, global offset, first cue wins at duplicate times.
/// Attribution: Folia-Lite LyricParser (AGPL-3.0), also credited by the Android importer.
struct LrcTimeline: Sendable {
    enum ParseError: Error { case tooLarge, tooManyCues, invalidText }
    private static let offset = try! NSRegularExpression(pattern: #"(?im)^\s*\[offset:([+-]?\d{1,7})]\s*$"#)
    private static let stamp = try! NSRegularExpression(pattern: #"\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?]"#)
    private static let wordStamp = try! NSRegularExpression(pattern: #"<\d{1,3}:\d{1,2}(?:[.:]\d{1,3})?>"#)
    static let maxBytes = 1_048_576
    private static let maxCues = 8192
    private var cues: [(start: Int, text: String)] = []
    var cueCount: Int { cues.count }
    func cueStart(at index: Int) -> Int { cues[index].start }
    func cueText(at index: Int) -> String { cues[index].text }
    var isEmpty: Bool { cues.isEmpty }

    init() {}

    static func load(from url: URL) throws -> Self {
        guard url.isFileURL, url.pathExtension.lowercased() == "lrc" else { throw ParseError.invalidText }
        let scoped = url.startAccessingSecurityScopedResource()
        defer { if scoped { url.stopAccessingSecurityScopedResource() } }
        let file = try FileHandle(forReadingFrom: url)
        defer { try? file.close() }
        var bytes = Data()
        while bytes.count <= maxBytes {
            let limit = min(65_536, maxBytes + 1 - bytes.count)
            guard let part = try file.read(upToCount: limit), !part.isEmpty else { break }
            bytes.append(part)
        }
        return try Self(data: bytes)
    }

    init(data: Data) throws {
        guard data.count <= Self.maxBytes else { throw ParseError.tooLarge }
        guard var input = String(data: data, encoding: .utf8) else { throw ParseError.invalidText }
        if input.first == "\u{feff}" { input.removeFirst() }
        let body = input as NSString
        let offsetMatch = Self.offset.firstMatch(in: input, range: NSRange(location: 0, length: body.length))
        let adjustment = offsetMatch.flatMap { Int(body.substring(with: $0.range(at: 1))) } ?? 0
        var values: [Int: String] = [:]
        for raw in input.split(whereSeparator: \.isNewline) {
            let line = String(raw).trimmingCharacters(in: .whitespaces)
            let source = line as NSString
            var tags: [Int] = []
            var cursor = 0
            while cursor < source.length, let match = Self.stamp.firstMatch(
                in: line, options: [.anchored], range: NSRange(location: cursor, length: source.length - cursor)) {
                cursor = NSMaxRange(match.range)
                let part = match.range(at: 3)
                let frac = part.location == NSNotFound ? "" : source.substring(with: part)
                if let minute = Int(source.substring(with: match.range(at: 1))),
                   let second = Int(source.substring(with: match.range(at: 2))), second < 60 {
                    let millis = Int((frac + "000").prefix(3)) ?? 0
                    tags.append(max(0, minute * 60_000 + second * 1000 + millis + adjustment))
                    guard tags.count <= Self.maxCues else { throw ParseError.tooManyCues }
                }
            }
            guard !tags.isEmpty else { continue }
            let words = source.substring(from: cursor)
            let visible = Self.wordStamp.stringByReplacingMatches(
                in: words, range: NSRange(words.startIndex..<words.endIndex, in: words), withTemplate: ""
            ).trimmingCharacters(in: .whitespacesAndNewlines)
            for time in tags where values[time] == nil {
                values[time] = visible
                guard values.count <= Self.maxCues else { throw ParseError.tooManyCues }
            }
        }
        if values.values.contains(where: { !$0.isEmpty }) { cues = values.sorted { $0.key < $1.key }.map { ($0.key, $0.value) } }
    }

    func text(atMilliseconds position: Int) -> String {
        var low = 0, high = cues.count
        while low < high {
            let middle = low + (high - low) / 2
            if cues[middle].start <= position { low = middle + 1 } else { high = middle }
        }
        return low == 0 ? "" : cues[low - 1].text
    }
}
