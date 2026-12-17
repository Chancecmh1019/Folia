package app.folia.player;

import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Objects;

/** A session-local ordered queue. Replacing or selecting it is a decision of the player after prepare. */
final class LocalTrackQueue<T> {
    private static final int MAX_TRACKS = 200;
    private final List<T> tracks;
    private final int index;

    private LocalTrackQueue(List<T> tracks, int index) {
        this.tracks = tracks;
        this.index = index;
    }

    static <T> LocalTrackQueue<T> empty() { return new LocalTrackQueue<>(Collections.emptyList(), -1); }

    static <T> LocalTrackQueue<T> of(List<T> selected) {
        LinkedHashSet<T> unique = new LinkedHashSet<>();
        for (T item : selected) {
            unique.add(Objects.requireNonNull(item));
            if (unique.size() > MAX_TRACKS) throw new IllegalArgumentException("Too many tracks");
        }
        return unique.isEmpty() ? empty() : new LocalTrackQueue<>(Collections.unmodifiableList(new ArrayList<>(unique)), 0);
    }

    List<T> tracks() { return tracks; }
    int index() { return index; }
    T current() { return index < 0 ? null : tracks.get(index); }
    boolean canAdvance() { return index >= 0 && index + 1 < tracks.size(); }

    LocalTrackQueue<T> select(int target) {
        if (target < 0 || target >= tracks.size()) throw new IndexOutOfBoundsException(Integer.toString(target));
        return target == index ? this : new LocalTrackQueue<>(tracks, target);
    }
}
