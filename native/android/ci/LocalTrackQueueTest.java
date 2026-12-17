package app.folia.player;

import java.util.List;
import java.util.stream.IntStream;

final class LocalTrackQueueTest {
    public static void main(String[] args) {
        LocalTrackQueue<String> empty = LocalTrackQueue.empty();
        assert empty.current() == null && !empty.canAdvance() && empty.index() == -1;
        LocalTrackQueue<String> queue = LocalTrackQueue.of(List.of("one", "two", "one", "three"));
        assert queue.tracks().equals(List.of("one", "two", "three"));
        assert queue.current().equals("one") && queue.canAdvance();
        LocalTrackQueue<String> pending = queue.select(1);
        assert pending.current().equals("two") && queue.current().equals("one");
        assert pending.select(2).current().equals("three") && !pending.select(2).canAdvance();
        assert pending.select(0).current().equals("one");
        try { pending.select(3); throw new AssertionError("out-of-bound selection accepted"); }
        catch (IndexOutOfBoundsException expected) {}
        try { LocalTrackQueue.of(IntStream.range(0, 201).boxed().toList()); throw new AssertionError("oversized queue accepted"); }
        catch (IllegalArgumentException expected) {}
        System.out.println("Android local queue order and boundary fixtures passed");
    }
}
