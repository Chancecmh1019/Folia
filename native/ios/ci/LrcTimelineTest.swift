import Foundation

@main struct LrcTimelineTest {
    static func main() throws {
        let lrc = try LrcTimeline(data: Data("\u{feff}[offset:-250]\r\n[00:01.25][00:03.0]繁體<00:01.30>歌詞\r\n[00:01.25]Duplicate\n[00:02.500]한국어\n[00:04]\n[00:61]invalid".utf8))
        precondition(lrc.text(atMilliseconds: 999) == "")
        precondition(lrc.text(atMilliseconds: 1000) == "繁體歌詞")
        precondition(lrc.text(atMilliseconds: 2250) == "한국어")
        precondition(lrc.text(atMilliseconds: 2750) == "繁體歌詞")
        precondition(lrc.text(atMilliseconds: 3750) == "")
        precondition(lrc.text(atMilliseconds: 1000) == "繁體歌詞")
        let noLyrics = try LrcTimeline(data: Data("[00:01]".utf8))
        precondition(noLyrics.isEmpty)
        do {
            _ = try LrcTimeline(data: Data(repeating: 0, count: LrcTimeline.maxBytes + 1))
            preconditionFailure("oversized file was accepted")
        } catch LrcTimeline.ParseError.tooLarge {}
        print("LRC parity fixtures passed")
    }
}
