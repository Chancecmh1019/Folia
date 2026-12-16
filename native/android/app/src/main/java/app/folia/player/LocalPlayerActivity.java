package app.folia.player;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.graphics.Color;
import android.media.AudioAttributes;
import android.media.AudioFocusRequest;
import android.media.AudioManager;
import android.media.MediaPlayer;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.provider.OpenableColumns;
import android.view.View;
import android.view.WindowInsets;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.SeekBar;
import android.widget.TextView;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.Locale;

/** Foreground, read-only playback for a track picked through Android's document chooser. */
public final class LocalPlayerActivity extends Activity {
    private static final int PICK_AUDIO = 41;
    private static final int PICK_LYRIC = 42;
    private static final int MAX_LYRIC_BYTES = 256 * 1024;
    private final ExecutorService lyricReader = Executors.newSingleThreadExecutor();
    private LrcTimeline lyricTimeline = LrcTimeline.EMPTY;
    private Uri lyricFile;
    private int lyricLoadGeneration;
    private int shownLyric = Integer.MIN_VALUE;
    private TextView lyricLine, lyricStatus;
    private Button pickLyric;
    private final Handler loop = new Handler(Looper.getMainLooper());
    private final AudioAttributes attributes = new AudioAttributes.Builder()
        .setUsage(AudioAttributes.USAGE_MEDIA).setContentType(AudioAttributes.CONTENT_TYPE_MUSIC).build();
    private MediaPlayer player;
    private AudioManager audioManager;
    private AudioFocusRequest focus;
    private TextView name, status, clock;
    private Button transport;
    private SeekBar scrubber;
    private Uri track;
    private boolean ready, foreground, dragging, completed;

    private final Runnable tick = new Runnable() {
        @Override public void run() {
            if (!foreground || !ready || player == null) return;
            try {
                drawPosition();
                if (player.isPlaying()) loop.postDelayed(this, 250);
            } catch (IllegalStateException ignored) {
                fail();
            }
        }
    };

    @Override public void onCreate(Bundle saved) {
        super.onCreate(saved);
        setVolumeControlStream(AudioManager.STREAM_MUSIC);
        audioManager = getSystemService(AudioManager.class);
        focus = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN)
            .setAudioAttributes(attributes).setWillPauseWhenDucked(true)
            .setOnAudioFocusChangeListener(value -> {
                if (value < 0) pausePlayback();
            }, loop).build();

        int padding = Math.round(24 * getResources().getDisplayMetrics().density);
        LinearLayout layout = new LinearLayout(this);
        layout.setOrientation(LinearLayout.VERTICAL);
        layout.setPadding(padding, padding, padding, padding);
        layout.setBackgroundColor(Color.rgb(18, 19, 29));
        View scroll = new android.widget.ScrollView(this);
        ((android.widget.ScrollView) scroll).addView(layout);
        if (android.os.Build.VERSION.SDK_INT >= 30) {
            scroll.setOnApplyWindowInsetsListener((view, insets) -> {
                android.graphics.Insets edges = insets.getInsets(
                    WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
                view.setPadding(edges.left, edges.top, edges.right, edges.bottom);
                return insets;
            });
        }
        setContentView(scroll);
        TextView heading = line(28);
        heading.setText(R.string.screen_title);
        layout.addView(heading);
        Button pick = new Button(this);
        pick.setText(R.string.choose_audio);
        pick.setOnClickListener(v -> choose());
        layout.addView(pick);
        name = line(18);
        name.setText(R.string.no_audio);
        layout.addView(name);
        status = line(14);
        status.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
        layout.addView(status);
        scrubber = new SeekBar(this);
        scrubber.setEnabled(false);
        scrubber.setContentDescription(getString(R.string.seek));
        scrubber.setOnSeekBarChangeListener(new SeekBar.OnSeekBarChangeListener() {
            @Override public void onStartTrackingTouch(SeekBar bar) { dragging = true; }
            @Override public void onStopTrackingTouch(SeekBar bar) { dragging = false; seek(bar.getProgress()); }
            @Override public void onProgressChanged(SeekBar bar, int position, boolean fromUser) {
                if (fromUser && !dragging) seek(position);
            }
        });
        layout.addView(scrubber);
        clock = line(14);
        layout.addView(clock);
        transport = new Button(this);
        transport.setText(R.string.play);
        transport.setEnabled(false);
        transport.setOnClickListener(v -> togglePlayback());
        layout.addView(transport);
        Button releaseNotes = new Button(this);
        releaseNotes.setText(R.string.release_notes);
        releaseNotes.setOnClickListener(v -> showReleaseNotes());
        layout.addView(releaseNotes);
        pickLyric = new Button(this);
        pickLyric.setText(R.string.choose_lyrics);
        pickLyric.setEnabled(false);
        pickLyric.setOnClickListener(v -> chooseLyrics());
        layout.addView(pickLyric);
        lyricStatus = line(14);
        lyricStatus.setText(R.string.lyrics_optional);
        layout.addView(lyricStatus);
        lyricLine = line(21);
        layout.addView(lyricLine);
        if (saved != null) {
            Uri savedTrack = saved.getParcelable("track");
            if (savedTrack != null) {
                open(savedTrack, saved.getInt("position"));
                Uri savedLyric = saved.getParcelable("lyric");
                if (track != null && savedLyric != null) loadLyrics(savedLyric);
            }
        }
    }

    private void showReleaseNotes() {
        String installedVersion = null;
        try {
            installedVersion = getPackageManager().getPackageInfo(getPackageName(), 0).versionName;
        } catch (PackageManager.NameNotFoundException ignored) {
            // Do not substitute release notes when Android cannot resolve the installed version.
        }
        String title = installedVersion == null || installedVersion.isEmpty()
            ? getString(R.string.release_notes)
            : getString(R.string.release_notes_title, installedVersion);
        int message = "0.0.1".equals(installedVersion)
            ? R.string.release_notes_0_0_1
            : R.string.release_notes_unavailable;
        new AlertDialog.Builder(this)
            .setTitle(title)
            .setMessage(message)
            .setPositiveButton(android.R.string.ok, null)
            .show();
    }

    private TextView line(int size) {
        TextView view = new TextView(this);
        view.setTextSize(size);
        view.setTextColor(Color.WHITE);
        return view;
    }

    private void choose() {
        try {
            startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT)
                .addCategory(Intent.CATEGORY_OPENABLE).setType("audio/*")
                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION), PICK_AUDIO);
        } catch (ActivityNotFoundException ignored) { status.setText(R.string.error_picker); }
    }

    private void chooseLyrics() {
        try {
            startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT)
                .addCategory(Intent.CATEGORY_OPENABLE).setType("*/*")
                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION), PICK_LYRIC);
        } catch (ActivityNotFoundException ignored) {
            lyricStatus.setText(R.string.lyrics_failed);
        }
    }

    private LrcTimeline readLyrics(Uri selected) throws IOException {
        try (InputStream input = getContentResolver().openInputStream(selected);
             ByteArrayOutputStream bytes = new ByteArrayOutputStream()) {
            if (input == null) throw new IOException("No lyric stream");
            byte[] buffer = new byte[8192];
            for (int count; (count = input.read(buffer)) != -1;) {
                if (bytes.size() + count > MAX_LYRIC_BYTES) throw new IOException("Lyric file too large");
                bytes.write(buffer, 0, count);
            }
            return LrcTimeline.parse(StandardCharsets.UTF_8.newDecoder().decode(ByteBuffer.wrap(bytes.toByteArray())).toString());
        }
    }

    private void loadLyrics(Uri selected) {
        if (track == null || !"content".equals(selected.getScheme())) return;
        int generation = ++lyricLoadGeneration;
        lyricStatus.setText(R.string.lyrics_loading);
        lyricReader.execute(() -> {
            LrcTimeline loaded;
            try { loaded = readLyrics(selected); }
            catch (IOException | RuntimeException ignored) { loaded = LrcTimeline.EMPTY; }
            LrcTimeline result = loaded;
            runOnUiThread(() -> {
                if (generation != lyricLoadGeneration || isFinishing() || isDestroyed()) return;
                if (result.isEmpty()) { lyricStatus.setText(R.string.lyrics_failed); return; }
                lyricFile = selected;
                lyricTimeline = result;
                shownLyric = Integer.MIN_VALUE;
                lyricStatus.setText(R.string.lyrics_loaded);
                if (ready && player != null) {
                    try { drawPosition(); }
                    catch (IllegalStateException ignored) { fail(); }
                }
            });
        });
    }

    @Override protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        if (request == PICK_AUDIO && result == RESULT_OK && data != null && data.getData() != null) {
            open(data.getData(), 0);
        } else if (request == PICK_LYRIC && result == RESULT_OK && data != null && data.getData() != null) {
            loadLyrics(data.getData());
        }
    }

    private void open(Uri selected, int start) {
        dropPlayer();
        if (!"content".equals(selected.getScheme())) { fail(); return; }
        track = selected;
        name.setText(displayName(selected));
        status.setText(R.string.loading);
        MediaPlayer candidate = new MediaPlayer();
        player = candidate;
        try {
            candidate.setAudioAttributes(attributes);
            candidate.setOnPreparedListener(prepared -> {
                if (prepared != player) return;
                ready = true;
                int duration = Math.max(0, prepared.getDuration());
                scrubber.setMax(duration);
                scrubber.setEnabled(duration > 0);
                transport.setEnabled(true);
                pickLyric.setEnabled(true);
                status.setText(R.string.ready);
                if (start > 0) seek(Math.min(start, duration));
                drawPosition();
            });
            candidate.setOnSeekCompleteListener(seeked -> {
                if (seeked == player && ready) drawPosition();
            });
            candidate.setOnCompletionListener(finished -> {
                if (finished != player) return;
                completed = true;
                releaseFocus();
                transport.setText(R.string.play);
                status.setText(R.string.complete);
                drawPosition();
            });
            candidate.setOnErrorListener((failed, what, extra) -> {
                if (failed == player) fail();
                return true;
            });
            candidate.setDataSource(this, selected);
            candidate.prepareAsync();
        } catch (IOException | RuntimeException ignored) {
            fail();
        }
    }

    private String displayName(Uri selected) {
        try (Cursor values = getContentResolver().query(selected,
                new String[]{OpenableColumns.DISPLAY_NAME}, null, null, null)) {
            if (values != null && values.moveToFirst() && !values.isNull(0)) return values.getString(0);
        } catch (RuntimeException ignored) {
            // A provider may not expose a display name. The granted file can still be playable.
        }
        return getString(R.string.selected_audio);
    }

    private void togglePlayback() {
        if (!foreground || !ready || player == null) return;
        try {
            if (player.isPlaying()) { pausePlayback(); return; }
            if (audioManager.requestAudioFocus(focus) != AudioManager.AUDIOFOCUS_REQUEST_GRANTED) {
                status.setText(R.string.error_focus);
                return;
            }
            if (completed) {
                player.seekTo(0, MediaPlayer.SEEK_CLOSEST);
                completed = false;
            }
            player.start();
            status.setText(R.string.playing);
            transport.setText(R.string.pause);
            loop.removeCallbacks(tick);
            loop.post(tick);
        } catch (IllegalStateException ignored) { fail(); }
    }

    private void pausePlayback() {
        loop.removeCallbacks(tick);
        if (ready && player != null) {
            try {
                if (player.isPlaying()) {
                    player.pause();
                    status.setText(R.string.paused);
                }
                transport.setText(R.string.play);
                drawPosition();
            } catch (IllegalStateException ignored) { fail(); }
        }
        releaseFocus();
    }

    private void seek(int position) {
        if (!ready || player == null) return;
        try {
            player.seekTo(position, MediaPlayer.SEEK_CLOSEST);
            completed = false;
        } catch (IllegalStateException ignored) { fail(); }
    }

    private void drawPosition() {
        int duration = Math.max(0, player.getDuration());
        int position = completed ? duration : Math.max(0, player.getCurrentPosition());
        if (!dragging) scrubber.setProgress(position);
        clock.setText(getString(R.string.position, time(position), time(duration)));
        int active = lyricTimeline.activeIndex(position);
        if (shownLyric != active) {
            shownLyric = active;
            lyricLine.setText(lyricTimeline.textAt(active));
        }
    }

    private static String time(int millis) {
        int seconds = millis / 1000;
        return String.format(Locale.getDefault(), "%d:%02d", seconds / 60, seconds % 60);
    }

    private void releaseFocus() {
        if (focus != null) audioManager.abandonAudioFocusRequest(focus);
    }

    private void dropPlayer() {
        ready = false;
        completed = false;
        dragging = false;
        loop.removeCallbacks(tick);
        releaseFocus();
        MediaPlayer old = player;
        player = null;
        if (old != null) old.release();
        transport.setText(R.string.play);
        transport.setEnabled(false);
        scrubber.setProgress(0);
        scrubber.setEnabled(false);
        clock.setText("");
        lyricLoadGeneration++;
        lyricTimeline = LrcTimeline.EMPTY;
        lyricFile = null;
        shownLyric = Integer.MIN_VALUE;
        pickLyric.setEnabled(false);
        lyricStatus.setText(R.string.lyrics_optional);
        lyricLine.setText("");
    }

    private void fail() {
        dropPlayer();
        track = null;
        status.setText(R.string.error_audio);
    }

    @Override protected void onResume() { super.onResume(); foreground = true; }

    @Override protected void onPause() {
        foreground = false;
        pausePlayback();
        super.onPause();
    }

    @Override protected void onSaveInstanceState(Bundle out) {
        super.onSaveInstanceState(out);
        if (track != null) out.putParcelable("track", track);
        if (lyricFile != null) out.putParcelable("lyric", lyricFile);
        if (ready && player != null) out.putInt("position", scrubber.getProgress());
    }

    @Override protected void onDestroy() {
        dropPlayer();
        lyricReader.shutdownNow();
        super.onDestroy();
    }
}
