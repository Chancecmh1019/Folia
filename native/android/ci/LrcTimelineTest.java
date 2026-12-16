package app.folia.player;

public class LrcTimelineTest {
    private static void expect(LrcTimeline timeline, long ms, String want) {
        String actual = timeline.textAt(timeline.activeIndex(ms));
        if (!want.equals(actual)) throw new AssertionError("At " + ms + " wanted [" + want + "] but got [" + actual + "]");
    }

    public static void main(String[] args) {
        LrcTimeline timeline = LrcTimeline.parse("\uFEFF[ar:Folia]\r\n[00:15.00]第三句\n[00:05.5][00:20.005]첫 줄\n[00:05.500]duplicate\n[00:09.2]\n");
        expect(timeline, 5_499, "");
        expect(timeline, 5_500, "첫 줄");
        expect(timeline, 9_200, "");
        expect(timeline, 16_000, "第三句");
        expect(timeline, 20_005, "첫 줄");
        expect(timeline, 5_500, "첫 줄"); // seek backward
        LrcTimeline enhanced = LrcTimeline.parse("[00:01.00]<00:01.00>夜 <00:01.35>空 [00:25.00]\n[offset:-250]");
        expect(enhanced, 749, "");
        expect(enhanced, 750, "夜 空 [00:25.00]");
        if (!LrcTimeline.parse("Not a lyric file [00:10.00]").isEmpty()) throw new AssertionError("Accepted timestamps embedded in prose");
        if (!LrcTimeline.parse("[00:99.999]invalid seconds").isEmpty()) throw new AssertionError("Accepted invalid seconds");
        expect(LrcTimeline.parse("[00:01:123]雪\n[offset:+200]"), 1_323, "雪");
        System.out.println("PASS LRC fractions, repeat stamps, duplicate handling, offsets, Unicode, and reverse seek.");
    }
}
