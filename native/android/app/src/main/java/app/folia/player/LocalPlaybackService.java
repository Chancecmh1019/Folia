package app.folia.player;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.media.AudioAttributes;
import android.media.AudioFocusRequest;
import android.media.AudioManager;
import app.folia.player.remote.TrackCredits;
import android.media.MediaDataSource;
import android.media.MediaPlayer;
import android.media.MediaMetadataRetriever;
import android.media.session.MediaSession;
import android.media.session.PlaybackState;
import android.net.Uri;
import android.database.Cursor;
import android.provider.OpenableColumns;
import java.util.Collections;
import java.util.List;
import android.os.Binder;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.SystemClock;

import java.io.IOException;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;

/** Owns the only player and exposes transport to the in-app UI and Android media controls. */
public final class LocalPlaybackService extends Service {
    private static final String CHANNEL = "folia-playback";
    private static final String TOGGLE = "app.folia.player.action.TOGGLE";
    // Internal immutable notification intents; the service is not exported.
    private static final String PREVIOUS = "app.folia.player.action.PREVIOUS";
    private static final String NEXT = "app.folia.player.action.NEXT";
    private static final int NOTIFICATION_ID = 1;
    private static final long PAUSE_RETENTION_MS = 10 * 60 * 1000;
    private final Handler main = new Handler(Looper.getMainLooper());
    // A single worker and one queued read keep rapid queue changes from piling up.
    private final ThreadPoolExecutor tagReader = new ThreadPoolExecutor(1, 1, 0L,
        TimeUnit.MILLISECONDS, new ArrayBlockingQueue<>(1), new ThreadPoolExecutor.DiscardOldestPolicy());
    private final LocalBinder binder = new LocalBinder();
    private final Runnable expire = this::leaveForeground;
    private final AudioAttributes attributes = new AudioAttributes.Builder()
        .setUsage(AudioAttributes.USAGE_MEDIA).setContentType(AudioAttributes.CONTENT_TYPE_MUSIC).build();
    private AudioManager audio;
    private AudioFocusRequest focus;
    private MediaSession session;
    private NotificationManager notifications;
    private MediaPlayer player;
    private MediaDataSource activeRemote, pendingRemote;
    private Runnable changed;
    private Uri track, lyricFile;
    private LocalTrackQueue<Uri> queue = LocalTrackQueue.empty();
    private MediaPlayer pending;
    private Runnable pendingTimeout;
    private boolean pendingAutoplay;
    List<Uri> queuedTracks() { return queue.tracks(); }
    int queueIndex() { return queue.index(); }
    private LrcTimeline lyrics = LrcTimeline.EMPTY;
    private String title;
    private TrackCredits credits = TrackCredits.EMPTY;
    private int status;
    private int duration;
    private boolean ready, playing, completed, promoted, hasFocus;
    private final BroadcastReceiver noisy = new BroadcastReceiver() {
        @Override public void onReceive(Context context, Intent intent) {
            if (AudioManager.ACTION_AUDIO_BECOMING_NOISY.equals(intent.getAction())) pause();
        }
    };

    final class LocalBinder extends Binder {
        LocalPlaybackService service() { return LocalPlaybackService.this; }
    }

    @Override public void onCreate() {
        super.onCreate();
        audio = getSystemService(AudioManager.class);
        notifications = getSystemService(NotificationManager.class);
        focus = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN)
            .setAudioAttributes(attributes).setWillPauseWhenDucked(true)
            .setOnAudioFocusChangeListener(value -> { if (value < 0 && hasFocus) pause(); }, main).build();
        notifications.createNotificationChannel(new NotificationChannel(
            CHANNEL, getString(R.string.screen_title), NotificationManager.IMPORTANCE_LOW));
        session = new MediaSession(this, "FoliaLocalPlayback");
        session.setSessionActivity(openApp());
        session.setCallback(new MediaSession.Callback() {
            @Override public void onPlay() { play(); }
            @Override public void onPause() { pause(); }
            @Override public void onSkipToPrevious() { skip(-1); }
            @Override public void onSkipToNext() { skip(1); }
            @Override public void onSeekTo(long millis) { seek(millis); }
        }, main);
        IntentFilter filter = new IntentFilter(AudioManager.ACTION_AUDIO_BECOMING_NOISY);
        if (Build.VERSION.SDK_INT >= 33) registerReceiver(noisy, filter, Context.RECEIVER_NOT_EXPORTED);
        else registerReceiver(noisy, filter);
    }

    @Override public IBinder onBind(Intent intent) { return binder; }

    @Override public int onStartCommand(Intent intent, int flags, int startId) {
        // Bound UI promotes the service before starting playback. A notification tap may
        // only act on a session that still exists, never open arbitrary content or revive playback.
        String action = intent == null ? null : intent.getAction();
        if (TOGGLE.equals(action) || PREVIOUS.equals(action) || NEXT.equals(action)) {
            if (promoted && ready) {
                if (TOGGLE.equals(action)) toggle();
                else skip(PREVIOUS.equals(action) ? -1 : 1);
            } else stopSelf(startId);
        } else if (!promoted) {
            stopSelf(startId);
        }
        return START_NOT_STICKY;
    }

    void observe(Runnable listener) { changed = listener; }
    void unobserve(Runnable listener) { if (changed == listener) changed = null; }
    Uri track() { return track; }
    String title() { return title; }
    TrackCredits credits() { return credits; }
    Uri lyricFile() { return lyricFile; }
    LrcTimeline lyrics() { return lyrics; }
    void setLyrics(Uri file, LrcTimeline timeline) { lyricFile = file; lyrics = timeline; }
    int status() { return status; }
    int duration() { return duration; }
    boolean ready() { return ready; }
    boolean playing() { return playing; }

    int position() {
        if (!ready || player == null) return 0;
        if (completed) return duration;
        try { return Math.max(0, player.getCurrentPosition()); }
        catch (IllegalStateException ignored) { return 0; }
    }

    void open(Uri selected, String displayName, int start) {
        if (selected == null || !"content".equals(selected.getScheme())) {
            rejectSelection();
            return;
        }
        prepare(LocalTrackQueue.of(Collections.singletonList(selected)), displayName, start, false);
    }

    void openQueue(List<Uri> files) {
        for (Uri file : files) {
            if (file == null || !"content".equals(file.getScheme())) {
                rejectSelection();
                return;
            }
        }
        try {
            LocalTrackQueue<Uri> selection = LocalTrackQueue.of(files);
            if (selection.current() == null) { rejectSelection(); return; }
            prepare(selection, null, 0, false);
        } catch (IllegalArgumentException ignored) { rejectSelection(); }
    }

    void selectQueueIndex(int index) {
        if (index < 0 || index >= queue.tracks().size() || index == queue.index()) return;
        prepare(queue.select(index), null, 0, playing);
    }

    private String displayName(Uri uri) {
        try (Cursor result = getContentResolver().query(uri,
                 new String[]{OpenableColumns.DISPLAY_NAME}, null, null, null)) {
            if (result != null && result.moveToFirst() && !result.isNull(0)) return result.getString(0);
        } catch (RuntimeException ignored) {}
        return getString(R.string.selected_audio);
    }

    private void prepare(LocalTrackQueue<Uri> selection, String displayName, int start, boolean autoplay) {
        prepare(selection, selection.current(), displayName, start, autoplay, null, TrackCredits.EMPTY);
    }

    void openRemote(MediaDataSource source, String displayName, TrackCredits sourceCredits) {
        // Private in-memory identity for the existing player's UI and media session.
        // It never contains the host, account key, playback URL, or document locator.
        Uri identity = new Uri.Builder().scheme("folia-remote").authority("session")
            .appendPath(java.util.UUID.randomUUID().toString()).build();
        prepare(LocalTrackQueue.empty(), identity, displayName, 0, false, source, sourceCredits);
    }

    private void prepare(LocalTrackQueue<Uri> selection, Uri selected, String displayName, int start,
                         boolean autoplay, MediaDataSource remote, TrackCredits sourceCredits) {
        cancelPending();
        final MediaPlayer candidate;
        try { candidate = new MediaPlayer(); }
        catch (RuntimeException ignored) { closeRemote(remote); rejectSelection(); return; }
        pending = candidate;
        pendingRemote = remote;
        pendingAutoplay = autoplay;
        if (!ready) status = R.string.loading;
        publish();
        try {
            candidate.setAudioAttributes(attributes);
            candidate.setOnPreparedListener(value -> {
                if (value != pending) return;
                boolean resume = pendingAutoplay;
                clearPendingTimeout();
                pending = null;
                pendingAutoplay = false;
                MediaPlayer previous = player;
                MediaDataSource previousRemote = activeRemote;
                player = value;
                activeRemote = pendingRemote;
                pendingRemote = null;
                closeRemote(previousRemote);
                if (previous != null) previous.release();
                main.removeCallbacks(expire);
                queue = selection;
                track = selected;
                title = displayName == null ? displayName(selected) : displayName;
                credits = sourceCredits;
                ready = true;
                playing = completed = false;
                lyricFile = null;
                lyrics = LrcTimeline.EMPTY;
                duration = Math.max(0, value.getDuration());
                status = R.string.ready;
                session.setMetadata(credits.metadata(title, duration));
                tagReader.getQueue().clear();
                if (remote == null && "content".equals(selected.getScheme())) readLocalTags(selected, value);
                if (start > 0) seek(start);
                if (resume) play();
                else {
                    releaseFocus();
                    publish();
                    retainPaused();
                }
            });
            candidate.setOnSeekCompleteListener(value -> { if (value == player) publish(); });
            candidate.setOnCompletionListener(value -> {
                if (value != player) return;
                playing = false;
                completed = true;
                status = R.string.complete;
                if (pending == null && queue.canAdvance()) {
                    prepare(queue.select(queue.index() + 1), null, 0, true);
                    return;
                }
                releaseFocus();
                publish();
                retainPaused();
            });
            candidate.setOnErrorListener((value, what, extra) -> {
                if (value == pending) rejectSelection();
                else if (value == player) fail();
                return true;
            });
            if (remote == null) candidate.setDataSource(this, selected);
            else candidate.setDataSource(remote);
            pendingTimeout = () -> { if (pending == candidate) rejectSelection(); };
            main.postDelayed(pendingTimeout, 15_000);
            candidate.prepareAsync();
        } catch (IOException | RuntimeException ignored) { rejectSelection(); }
    }

    private void readLocalTags(Uri selected, MediaPlayer owner) {
        tagReader.execute(() -> {
            final String name, artist, album;
            try {
                MediaMetadataRetriever tags = new MediaMetadataRetriever();
                try {
                    tags.setDataSource(this, selected);
                    name = safeTag(tags.extractMetadata(MediaMetadataRetriever.METADATA_KEY_TITLE));
                    artist = safeTag(tags.extractMetadata(MediaMetadataRetriever.METADATA_KEY_ARTIST));
                    album = safeTag(tags.extractMetadata(MediaMetadataRetriever.METADATA_KEY_ALBUM));
                } finally {
                    // close() is API 29; release() also supports our API 26 minimum.
                    tags.release();
                }
            } catch (IOException | RuntimeException ignored) {
                return; // Missing permission or invalid metadata must not interrupt playback.
            }
            if (name.isEmpty() && artist.isEmpty() && album.isEmpty()) return;
            main.post(() -> {
                if (player != owner || !ready) return; // Only the committed player can receive credits.
                if (!name.isEmpty()) title = name;
                credits = new TrackCredits(artist, album);
                session.setMetadata(credits.metadata(title, duration));
                publish();
            });
        });
    }

    private static String safeTag(String input) {
        if (input == null || input.length() > 512) return "";
        return input.trim();
    }

    private void clearPendingTimeout() {
        if (pendingTimeout != null) main.removeCallbacks(pendingTimeout);
        pendingTimeout = null;
    }

    private void cancelPending() {
        clearPendingTimeout();
        MediaPlayer discarded = pending;
        MediaDataSource discardedRemote = pendingRemote;
        pending = null;
        pendingRemote = null;
        pendingAutoplay = false;
        closeRemote(discardedRemote);
        if (discarded != null) discarded.release();
    }

    private static void closeRemote(MediaDataSource remote) {
        if (remote != null) {
            try { remote.close(); }
            catch (IOException | RuntimeException ignored) { }
        }
    }

    private void rejectSelection() {
        cancelPending();
        if (!playing) {
            releaseFocus();
            retainPaused();
        }
        status = R.string.error_audio;
        publish();
    }

    void toggle() { if (playing) pause(); else play(); }

    private void play() {
        if (!ready || player == null || playing) return;
        main.removeCallbacks(expire);
        if (!promoted) {
            try {
                startService(new Intent(this, LocalPlaybackService.class));
                startForeground(NOTIFICATION_ID, notification());
                promoted = true;
                session.setActive(true);
            } catch (IllegalStateException | SecurityException ignored) {
                leaveForeground();
                status = R.string.error_focus;
                publish();
                return;
            }
        }
        if (audio.requestAudioFocus(focus) != AudioManager.AUDIOFOCUS_REQUEST_GRANTED) {
            status = R.string.error_focus;
            publish();
            leaveForeground();
            return;
        }
        hasFocus = true;
        try {
            if (completed) seek(0);
            player.start();
            playing = true;
            status = R.string.playing;
            publish();
        } catch (IllegalStateException ignored) { fail(); }
    }

    private void pause() {
        pendingAutoplay = false;
        if (!playing || player == null) return;
        try {
            player.pause();
            playing = false;
            status = R.string.paused;
            releaseFocus();
            publish();
            retainPaused();
        } catch (IllegalStateException ignored) { fail(); }
    }

    void seek(long position) {
        if (!ready || player == null) return;
        try {
            player.seekTo(Math.max(0L, Math.min(position, duration)), MediaPlayer.SEEK_CLOSEST);
            if (completed) status = R.string.paused;
            completed = false;
        } catch (IllegalStateException ignored) { fail(); }
    }

    private PendingIntent openApp() {
        return PendingIntent.getActivity(this, 0, new Intent(this, LocalPlayerActivity.class)
            .addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP), PendingIntent.FLAG_IMMUTABLE);
    }

    private boolean canSkip(int direction) {
        int current = queue.index();
        int target = current + direction;
        return ready && pending == null && current >= 0 && target >= 0 && target < queue.tracks().size();
    }

    private void skip(int direction) {
        if (canSkip(direction)) selectQueueIndex(queue.index() + direction);
    }

    private PendingIntent mediaAction(String action) {
        return PendingIntent.getService(this, 1,
            new Intent(this, LocalPlaybackService.class).setAction(action), PendingIntent.FLAG_IMMUTABLE);
    }

    private Notification notification() {
        int icon = playing ? android.R.drawable.ic_media_pause : android.R.drawable.ic_media_play;
        boolean previous = canSkip(-1);
        boolean next = canSkip(1);
        Notification.Builder builder = new Notification.Builder(this, CHANNEL)
            .setSmallIcon(android.R.drawable.ic_media_play).setContentTitle(title)
            .setContentIntent(openApp()).setVisibility(Notification.VISIBILITY_PRIVATE)
            .setOnlyAlertOnce(true).setOngoing(playing);
        if (!credits.artist.isEmpty()) builder.setContentText(credits.artist);
        if (previous) builder.addAction(new Notification.Action.Builder(android.R.drawable.ic_media_previous,
            getString(R.string.queue_previous), mediaAction(PREVIOUS)).build());
        builder.addAction(new Notification.Action.Builder(icon,
            getString(playing ? R.string.pause : R.string.play), mediaAction(TOGGLE)).build());
        if (next) builder.addAction(new Notification.Action.Builder(android.R.drawable.ic_media_next,
            getString(R.string.queue_next), mediaAction(NEXT)).build());
        int[] compact = previous && next ? new int[]{0, 1, 2} : previous || next ? new int[]{0, 1} : new int[]{0};
        return builder.setStyle(new Notification.MediaStyle().setMediaSession(session.getSessionToken())
            .setShowActionsInCompactView(compact)).build();
    }

    private void publish() {
        int state = ready ? (playing ? PlaybackState.STATE_PLAYING : PlaybackState.STATE_PAUSED)
            : (track == null ? PlaybackState.STATE_NONE : PlaybackState.STATE_BUFFERING);
        long actions = ready ? PlaybackState.ACTION_PLAY | PlaybackState.ACTION_PAUSE
            | PlaybackState.ACTION_PLAY_PAUSE | PlaybackState.ACTION_SEEK_TO : 0;
        if (canSkip(-1)) actions |= PlaybackState.ACTION_SKIP_TO_PREVIOUS;
        if (canSkip(1)) actions |= PlaybackState.ACTION_SKIP_TO_NEXT;
        session.setPlaybackState(new PlaybackState.Builder()
            .setActions(actions)
            .setState(state, position(), playing ? 1f : 0f, SystemClock.elapsedRealtime()).build());
        // Replace the existing foreground MediaStyle notification; never post a
        // general notification or request notification permission for local playback.
        if (promoted) startForeground(NOTIFICATION_ID, notification());
        if (changed != null) changed.run();
    }

    private void retainPaused() {
        main.removeCallbacks(expire);
        if (promoted) main.postDelayed(expire, PAUSE_RETENTION_MS);
    }

    private void releaseFocus() {
        if (!hasFocus) return;
        hasFocus = false;
        audio.abandonAudioFocusRequest(focus);
    }

    private void leaveForeground() {
        main.removeCallbacks(expire);
        session.setActive(false);
        if (promoted) {
            promoted = false;
            stopForeground(STOP_FOREGROUND_REMOVE);
        }
        stopSelf();
    }

    private void drop() {
        tagReader.getQueue().clear();
        cancelPending();
        queue = LocalTrackQueue.empty();
        releaseFocus();
        leaveForeground();
        ready = playing = completed = false;
        track = null;
        lyricFile = null;
        lyrics = LrcTimeline.EMPTY;
        title = null;
        credits = TrackCredits.EMPTY;
        duration = 0;
        MediaPlayer old = player;
        MediaDataSource oldRemote = activeRemote;
        player = null;
        activeRemote = null;
        closeRemote(oldRemote);
        if (old != null) old.release();
        session.setMetadata(null);
    }

    private void fail() {
        drop();
        status = R.string.error_audio;
        publish();
    }

    @Override public void onDestroy() {
        changed = null;
        unregisterReceiver(noisy);
        drop();
        tagReader.shutdownNow();
        session.release();
        super.onDestroy();
    }
}
