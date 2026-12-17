package app.folia.player;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Local line-synchronized LRC, adapted to the native player from the LRC
 * timestamp and duplicate handling in Folia-Lite's AGPL-3.0 LyricParser.kt.
 * Reference: furry-maimai-fork/folia-lite @ fb65d6da0bdc3498721e6fcb974bc75538061e03.
 */
final class LrcTimeline {
    private static final int MAX_CUES = 8192;
    private static final Pattern STAMP = Pattern.compile("\\[(\\d{1,3}):(\\d{1,2})(?:[.:](\\d{1,3}))?]");
    private static final Pattern OFFSET = Pattern.compile("(?im)^\\s*\\[offset:([+-]?\\d{1,7})]\\s*$");
    private static final Pattern WORD_STAMP = Pattern.compile("<\\d{1,3}:\\d{1,2}(?:[.:]\\d{1,3})?>");
    static final LrcTimeline EMPTY = new LrcTimeline(new TreeMap<>());

    private final long[] start;
    private final String[] text;
    private LrcTimeline(TreeMap<Long, String> cues) {
        start = new long[cues.size()];
        text = new String[cues.size()];
        int i = 0;
        for (Map.Entry<Long, String> entry : cues.entrySet()) {
            start[i] = entry.getKey();
            text[i++] = entry.getValue();
        }
    }

    static LrcTimeline parse(String input) {
        if (input.startsWith("\uFEFF")) input = input.substring(1);
        Matcher off = OFFSET.matcher(input);
        long offset = off.find() ? Long.parseLong(off.group(1)) : 0;
        TreeMap<Long, String> cues = new TreeMap<>();
        boolean hasText = false;
        for (String original : input.split("\\r\\n|[\\r\\n]")) {
            String line = original.trim();
            Matcher stamp = STAMP.matcher(line);
            List<Long> times = new ArrayList<>();
            int startOfText = 0;
            while (startOfText < line.length() && stamp.region(startOfText, line.length()).lookingAt()) {
                int seconds = Integer.parseInt(stamp.group(2));
                String fraction = stamp.group(3);
                int millis = fraction == null ? 0 : Integer.parseInt((fraction + "00").substring(0, 3));
                if (seconds < 60) times.add(Math.max(0, Long.parseLong(stamp.group(1)) * 60_000
                    + seconds * 1000L + millis + offset));
                startOfText = stamp.end();
                if (times.size() > MAX_CUES) throw new IllegalArgumentException("Too many lyric timestamps");
            }
            if (times.isEmpty()) continue;
            // Enhanced LRC can still display its text; only the leading line tags drive timing.
            String visible = WORD_STAMP.matcher(line.substring(startOfText)).replaceAll("").trim();
            hasText |= !visible.isEmpty();
            for (long time : times) {
                cues.putIfAbsent(time, visible);
                if (cues.size() > MAX_CUES) throw new IllegalArgumentException("Too many lyric cues");
            }
        }
        return hasText && !cues.isEmpty() ? new LrcTimeline(cues) : EMPTY;
    }

    int cueCount() { return start.length; }
    long cueStartAt(int index) { return start[index]; }

    boolean isEmpty() { return start.length == 0; }

    int activeIndex(long positionMs) {
        int left = 0, right = start.length;
        while (left < right) {
            int mid = left + (right - left) / 2;
            if (start[mid] <= positionMs) left = mid + 1;
            else right = mid;
        }
        return left - 1;
    }

    String textAt(int index) { return index < 0 ? "" : text[index]; }
}
