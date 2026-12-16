package app.folia.player;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.ClipData;
import android.content.ComponentName;
import android.content.Context;
import android.content.ServiceConnection;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.graphics.Color;
import android.media.AudioManager;
import android.media.MediaDataSource;
import android.text.InputType;
import android.view.WindowManager;
import android.widget.EditText;
import app.folia.player.remote.OpenSubsonicClient;
import app.folia.player.remote.TrackCredits;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.IBinder;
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
import java.util.ArrayList;
import java.util.List;

/** Read-only local player UI. The native service owns the transport and media session. */
public final class LocalPlayerActivity extends Activity {
    private static final int PICK_AUDIO = 41;
    private static final int PICK_LYRIC = 42;
    private static final int PICK_QUEUE = 43;
    private static final int PICK_SAVED_PLAYLIST = 44;
    private static final int MAX_LYRIC_BYTES = 256 * 1024;
    private final ExecutorService lyricReader = Executors.newSingleThreadExecutor();
    private LrcTimeline lyricTimeline = LrcTimeline.EMPTY;
    private Uri lyricFile;
    private int lyricLoadGeneration;
    private int shownLyric = Integer.MIN_VALUE;
    private TextView lyricLine, lyricStatus;
    private Button pickLyric, browseLyrics, previous, next;
    private Button queuePosition;
    private final ExecutorService queueReader = Executors.newSingleThreadExecutor();
    private AlertDialog queueDialog;
    private int queueRequest;
    private final ExecutorService playlistWorker = Executors.newSingleThreadExecutor();
    private SavedLocalPlaylist savedPlaylist;
    private Button playlistButton;
    private TextView playlistFeedback;
    private int audioSelectionEpoch;
    private final ExecutorService remoteWorker = Executors.newSingleThreadExecutor();
    private Button remoteLibrary;
    private List<Uri> pendingQueue;
    private LinearLayout queueControls;
    private Uri restoreLyrics, restoreAudio;
    private final Handler loop = new Handler(Looper.getMainLooper());
    private LocalPlaybackService playback;
    private final Runnable playbackChanged = this::updatePlayback;
    private TextView name, status, clock, artistCredit, albumCredit;
    private Button transport;
    private SeekBar scrubber;
    private Uri track, pendingTrack, pendingLyric;
    private int pendingPosition;
    private boolean bound, foreground, dragging;

    private final Runnable tick = new Runnable() {
        @Override public void run() {
            if (!foreground || playback == null || !playback.ready()) return;
            drawPosition();
            if (playback.playing()) loop.postDelayed(this, 250);
        }
    };

    private final ServiceConnection playerConnection = new ServiceConnection() {
        @Override public void onServiceConnected(ComponentName name, IBinder binder) {
            playback = ((LocalPlaybackService.LocalBinder) binder).service();
            playback.observe(playbackChanged);
            Uri audio = pendingTrack;
            Uri lyric = pendingLyric;
            int position = pendingPosition;
            pendingTrack = pendingLyric = null;
            List<Uri> queued = pendingQueue;
            pendingQueue = null;
            if (queued != null) playback.openQueue(queued);
            else if (audio != null) {
                restoreLyrics = lyric;
                restoreAudio = audio;
                if (!audio.equals(playback.track())) playback.open(audio, displayName(audio), position);
            }
            updatePlayback();
        }

        @Override public void onServiceDisconnected(ComponentName name) {
            playback = null;
            updatePlayback();
        }
    };

    @Override public void onCreate(Bundle saved) {
        super.onCreate(saved);
        setVolumeControlStream(AudioManager.STREAM_MUSIC);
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

        Button queuePicker = new Button(this);
        queuePicker.setText(R.string.choose_queue);
        queuePicker.setOnClickListener(v -> chooseQueue());
        layout.addView(queuePicker);


        queueControls = new LinearLayout(this);
        queueControls.setVisibility(View.GONE);
        queueControls.setOrientation(LinearLayout.HORIZONTAL);
        previous = new Button(this);
        previous.setText(R.string.queue_previous);
        previous.setEnabled(false);
        previous.setOnClickListener(v -> {
            if (playback != null) playback.selectQueueIndex(playback.queueIndex() - 1);
        });
        next = new Button(this);
        next.setText(R.string.queue_next);
        next.setEnabled(false);
        next.setOnClickListener(v -> {
            if (playback != null) playback.selectQueueIndex(playback.queueIndex() + 1);
        });
        queueControls.addView(previous, new LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1));
        queueControls.addView(next, new LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1));
        layout.addView(queueControls);
        queuePosition = new Button(this);
        queuePosition.setVisibility(View.GONE);
        queuePosition.setOnClickListener(v -> showQueue());
        layout.addView(queuePosition);
        name = line(18);
        name.setText(R.string.no_audio);
        layout.addView(name);
        artistCredit = line(15);
        artistCredit.setVisibility(View.GONE);
        layout.addView(artistCredit);
        albumCredit = line(15);
        albumCredit.setVisibility(View.GONE);
        layout.addView(albumCredit);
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
        savedPlaylist = new SavedLocalPlaylist(getApplicationContext());
        playlistButton = new Button(this);
        playlistButton.setText(R.string.saved_playlist);
        playlistButton.setOnClickListener(v -> showPlaylistMenu());
        layout.addView(playlistButton);
        playlistFeedback = line(14);
        playlistFeedback.setVisibility(View.GONE);
        playlistFeedback.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
        layout.addView(playlistFeedback);
        Button releaseNotes = new Button(this);
        releaseNotes.setText(R.string.release_notes);
        releaseNotes.setOnClickListener(v -> showReleaseNotes());
        layout.addView(releaseNotes);
        pickLyric = new Button(this);
        pickLyric.setText(R.string.choose_lyrics);
        pickLyric.setEnabled(false);
        pickLyric.setOnClickListener(v -> chooseLyrics());
        layout.addView(pickLyric);
        browseLyrics = new Button(this);
        browseLyrics.setText(R.string.browse_lyrics);
        browseLyrics.setVisibility(View.GONE);
        browseLyrics.setOnClickListener(v -> showLyrics());
        layout.addView(browseLyrics);
        lyricStatus = line(14);
        lyricStatus.setText(R.string.lyrics_optional);
        layout.addView(lyricStatus);
        lyricLine = line(21);
        layout.addView(lyricLine);
        remoteLibrary = new Button(this);
        remoteLibrary.setText(R.string.remote_library);
        remoteLibrary.setOnClickListener(v -> openRemoteLibraryDialog());
        layout.addView(remoteLibrary);
        if (saved != null) {
            pendingTrack = saved.getParcelable("track");
            pendingLyric = saved.getParcelable("lyric");
            pendingPosition = saved.getInt("position");
        }
        bound = bindService(new Intent(this, LocalPlaybackService.class), playerConnection, Context.BIND_AUTO_CREATE);
        if (!bound) status.setText(R.string.error_audio);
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
        int message = ("0.0.1".equals(installedVersion) || "0.0.1-dev.1".equals(installedVersion))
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
        audioSelectionEpoch++;
        try {
            startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT)
                .addCategory(Intent.CATEGORY_OPENABLE).setType("audio/*")
                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION), PICK_AUDIO);
        } catch (ActivityNotFoundException ignored) { status.setText(R.string.error_picker); }
    }

    private void chooseQueue() {
        audioSelectionEpoch++;
        try {
            startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT)
                .addCategory(Intent.CATEGORY_OPENABLE).setType("audio/*")
                .putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true)
                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION), PICK_QUEUE);
        } catch (ActivityNotFoundException ignored) { status.setText(R.string.error_picker); }
    }

    private List<Uri> collectAudio(Intent data, int limit) {
        List<Uri> tracks = new ArrayList<>();
        ClipData clips = data.getClipData();
        if (clips != null) {
            if (clips.getItemCount() > limit) return java.util.Collections.emptyList();
            for (int i = 0; i < clips.getItemCount(); i++) {
                Uri uri = clips.getItemAt(i).getUri();
                if (uri == null || !"content".equals(uri.getScheme())) {
                    return java.util.Collections.emptyList();
                }
                tracks.add(uri);
            }
        } else if (data.getData() != null && "content".equals(data.getData().getScheme())) {
            tracks.add(data.getData());
        }
        return tracks;
    }

    private void acceptQueue(Intent data) {
        List<Uri> tracks = collectAudio(data, 200);
        if (tracks.isEmpty()) { status.setText(R.string.error_queue); return; }
        openQueue(tracks);
    }

    private void openQueue(List<Uri> tracks) {
        if (playback == null) {
            pendingQueue = tracks;
            pendingTrack = pendingLyric = null;
        } else {
            playback.openQueue(tracks);
        }
    }

    private void showPlaylistMenu() {
        new AlertDialog.Builder(this)
            .setTitle(R.string.saved_playlist)
            .setItems(new CharSequence[] { getString(R.string.saved_playlist_open),
                getString(R.string.saved_playlist_replace), getString(R.string.saved_playlist_clear) },
                (dialog, index) -> {
                    if (index == 0) {
                        int request = ++audioSelectionEpoch;
                        runPlaylistAction(() -> openSavedPlaylist(request));
                    }
                    if (index == 1) confirmChoosePlaylist();
                    if (index == 2) new AlertDialog.Builder(this)
                        .setTitle(R.string.saved_playlist_clear)
                        .setMessage(R.string.saved_playlist_clear_confirm)
                        .setPositiveButton(android.R.string.ok, (confirm, action) ->
                            runPlaylistAction(() -> {
                                savedPlaylist.clear();
                                onPlaylistUi(() -> notifyPlaylist(R.string.saved_playlist_cleared));
                            }))
                        .setNegativeButton(android.R.string.cancel, null)
                        .show();
                })
            .setNegativeButton(android.R.string.cancel, null)
            .show();
    }

    private void confirmChoosePlaylist() {
        new AlertDialog.Builder(this)
            .setTitle(R.string.saved_playlist_replace)
            .setMessage(getString(R.string.saved_playlist_replace_confirm, SavedLocalPlaylist.LIMIT))
            .setPositiveButton(android.R.string.ok, (dialog, button) -> {
                try {
                    startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT)
                        .addCategory(Intent.CATEGORY_OPENABLE).setType("audio/*")
                        .putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true)
                        .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION),
                        PICK_SAVED_PLAYLIST);
                } catch (ActivityNotFoundException ignored) { notifyPlaylist(R.string.error_picker); }
            })
            .setNegativeButton(android.R.string.cancel, null)
            .show();
    }

    private interface PlaylistAction {
        void run() throws IOException;
    }

    private void runPlaylistAction(PlaylistAction action) {
        playlistButton.setEnabled(false);
        playlistFeedback.setVisibility(View.GONE);
        playlistWorker.execute(() -> {
            try {
                action.run();
            } catch (IOException | RuntimeException failure) {
                onPlaylistUi(() -> notifyPlaylist(R.string.saved_playlist_error));
            } finally {
                onPlaylistUi(() -> playlistButton.setEnabled(true));
            }
        });
    }

    private void onPlaylistUi(Runnable action) {
        loop.post(() -> {
            if (!isFinishing() && !isDestroyed()) action.run();
        });
    }

    private void openSavedPlaylist(int request) throws IOException {
        SavedLocalPlaylist.Snapshot snapshot = savedPlaylist.load();
        onPlaylistUi(() -> {
            if (!foreground || request != audioSelectionEpoch) return;
            if (snapshot.available.isEmpty()) {
                notifyPlaylist(snapshot.missing == 0 ? R.string.saved_playlist_empty : R.string.saved_playlist_missing);
                return;
            }
            openQueue(snapshot.available);
            if (snapshot.missing > 0) notifyPlaylist(R.string.saved_playlist_missing);
        });
    }

    private void notifyPlaylist(int message) {
        playlistFeedback.setText(message);
        playlistFeedback.setVisibility(View.VISIBLE);
    }

    private void showQueue() {
        if (playback == null || !playback.ready() || queueDialog != null) return;
        LocalPlaybackService service = playback;
        List<Uri> snapshot = new ArrayList<>(service.queuedTracks());
        if (snapshot.size() < 2) return;
        int request = ++queueRequest;
        queuePosition.setEnabled(false);
        queueReader.execute(() -> {
            String[] labels = new String[snapshot.size()];
            for (int i = 0; i < labels.length; i++) {
                if (Thread.currentThread().isInterrupted()) return;
                labels[i] = displayName(snapshot.get(i));
            }
            loop.post(() -> {
                if (request != queueRequest || isFinishing() || isDestroyed()) return;
                queuePosition.setEnabled(true);
                if (!foreground || !isCurrentQueue(service, snapshot)) return;
                queueDialog = new AlertDialog.Builder(this)
                    .setTitle(R.string.queue_list_title)
                    .setSingleChoiceItems(labels, service.queueIndex(), (dialog, index) -> {
                        dialog.dismiss();
                        if (isCurrentQueue(service, snapshot)) {
                            service.selectQueueIndex(index);
                        } else {
                            android.widget.Toast.makeText(this, R.string.queue_changed,
                                android.widget.Toast.LENGTH_SHORT).show();
                        }
                    })
                    .setNegativeButton(android.R.string.cancel, null)
                    .create();
                queueDialog.setOnDismissListener(dialog -> queueDialog = null);
                queueDialog.show();
            });
        });
    }

    private boolean isCurrentQueue(LocalPlaybackService service, List<Uri> snapshot) {
        return playback == service && service.ready() && service.queuedTracks().equals(snapshot);
    }

    private void openRemoteLibraryDialog() {
        LinearLayout fields = new LinearLayout(this);
        fields.setOrientation(LinearLayout.VERTICAL);
        int padding = Math.round(20 * getResources().getDisplayMetrics().density);
        fields.setPadding(padding, 0, padding, 0);
        TextView notice = new TextView(this);
        notice.setText(R.string.remote_library_description);
        fields.addView(notice);
        EditText address = new EditText(this);
        address.setSingleLine();
        address.setHint(R.string.remote_library_server);
        address.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI);
        address.setFilters(new android.text.InputFilter[]{new android.text.InputFilter.LengthFilter(2048)});
        fields.addView(address);
        EditText key = new EditText(this);
        key.setSingleLine();
        key.setHint(R.string.remote_library_key);
        key.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_PASSWORD);
        key.setImeOptions(android.view.inputmethod.EditorInfo.IME_FLAG_NO_PERSONALIZED_LEARNING);
        key.setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_NO);
        key.setSaveEnabled(false);
        key.setFilters(new android.text.InputFilter[]{new android.text.InputFilter.LengthFilter(240)});
        fields.addView(key);
        EditText query = new EditText(this);
        query.setSingleLine();
        query.setHint(R.string.remote_library_query);
        query.setFilters(new android.text.InputFilter[]{new android.text.InputFilter.LengthFilter(200)});
        fields.addView(query);
        android.widget.ScrollView scroll = new android.widget.ScrollView(this);
        scroll.addView(fields);
        AlertDialog dialog = new AlertDialog.Builder(this)
            .setTitle(R.string.remote_library)
            .setView(scroll)
            .setPositiveButton(R.string.remote_library_search, null)
            .setNeutralButton(R.string.remote_library_playlists, null)
            .setNegativeButton(android.R.string.cancel, null)
            .create();
        dialog.setOnDismissListener(closed -> key.setText(""));
        if (dialog.getWindow() != null) dialog.getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        dialog.show();
        if (dialog.getWindow() != null) dialog.getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        dialog.getButton(AlertDialog.BUTTON_NEUTRAL).setOnClickListener(v -> {
            if (address.getText().toString().trim().isEmpty() || key.length() == 0) {
                notice.setText(R.string.remote_library_playlist_connection);
                return;
            }
            String server = address.getText().toString();
            String secret = key.getText().toString();
            key.setText("");
            dialog.dismiss();
            listRemotePlaylists(server, secret);
        });
        dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener(v -> {
            if (address.length() == 0 || key.length() == 0 || query.getText().toString().trim().isEmpty()) {
                notice.setText(R.string.remote_library_invalid);
                return;
            }
            String server = address.getText().toString();
            String secret = key.getText().toString();
            String terms = query.getText().toString();
            key.setText("");
            dialog.dismiss();
            searchRemoteLibrary(server, secret, terms);
        });
    }

    private void searchRemoteLibrary(String server, String key, String query) {
        int request = ++audioSelectionEpoch;
        remoteLibrary.setEnabled(false);
        remoteWorker.execute(() -> {
            try {
                OpenSubsonicClient client = new OpenSubsonicClient(server);
                client.checkSupport();
                List<OpenSubsonicClient.Track> rows = client.search(query, key);
                loop.post(() -> {
                    if (isFinishing() || isDestroyed()) return;
                    remoteLibrary.setEnabled(true);
                    if (request != audioSelectionEpoch || !foreground) return;
                    if (rows.isEmpty()) {
                        showRemoteMessage(R.string.remote_library_empty);
                        return;
                    }
                    String[] labels = new String[rows.size()];
                    for (int i = 0; i < rows.size(); i++) {
                        OpenSubsonicClient.Track track = rows.get(i);
                        labels[i] = track.artist.isEmpty() ? track.title
                            : getString(R.string.remote_library_result, track.title, track.artist);
                    }
                    new AlertDialog.Builder(this)
                        .setTitle(R.string.remote_library_results)
                        .setItems(labels, (dialog, selected) -> {
                            if (request == audioSelectionEpoch && foreground) {
                                loadRemoteTrack(client, rows.get(selected), key);
                            }
                        })
                        .setNegativeButton(android.R.string.cancel, null)
                        .show();
                });
            } catch (OpenSubsonicClient.ServiceException failure) {
                remoteFailure(request, remoteMessage(failure));
            }
        });
    }

    private void listRemotePlaylists(String server, String key) {
        int request = ++audioSelectionEpoch;
        remoteLibrary.setEnabled(false);
        remoteWorker.execute(() -> {
            try {
                OpenSubsonicClient client = new OpenSubsonicClient(server);
                client.checkSupport();
                List<OpenSubsonicClient.Playlist> rows = client.playlists(key);
                loop.post(() -> {
                    if (isFinishing() || isDestroyed()) return;
                    remoteLibrary.setEnabled(true);
                    if (request != audioSelectionEpoch || !foreground) return;
                    if (rows.isEmpty()) {
                        showRemoteMessage(R.string.remote_library_no_playlists);
                        return;
                    }
                    String[] labels = new String[rows.size()];
                    for (int i = 0; i < rows.size(); i++) labels[i] = rows.get(i).name;
                    new AlertDialog.Builder(this).setTitle(R.string.remote_library_playlist_list_title)
                        .setItems(labels, (dialog, selected) -> {
                            if (request == audioSelectionEpoch && foreground) {
                                openRemotePlaylist(client, rows.get(selected), key);
                            }
                        })
                        .setNegativeButton(android.R.string.cancel, null)
                        .show();
                });
            } catch (OpenSubsonicClient.ServiceException failure) {
                remoteFailure(request, remoteMessage(failure));
            }
        });
    }

    private void openRemotePlaylist(OpenSubsonicClient client, OpenSubsonicClient.Playlist selection, String key) {
        int request = ++audioSelectionEpoch;
        remoteLibrary.setEnabled(false);
        remoteWorker.execute(() -> {
            try {
                OpenSubsonicClient.PlaylistRows result = client.playlistTracks(selection, key);
                loop.post(() -> {
                    if (isFinishing() || isDestroyed()) return;
                    remoteLibrary.setEnabled(true);
                    if (request != audioSelectionEpoch || !foreground) return;
                    if (result.tracks.isEmpty()) {
                        showRemoteMessage(R.string.remote_library_empty_playlist);
                        return;
                    }
                    String[] labels = new String[result.tracks.size()];
                    for (int i = 0; i < labels.length; i++) {
                        OpenSubsonicClient.Track track = result.tracks.get(i);
                        labels[i] = track.artist.isEmpty() ? track.title
                            : getString(R.string.remote_library_result, track.title, track.artist);
                    }
                    String title = result.truncated ? getString(R.string.remote_library_playlist_limit, selection.name)
                        : selection.name;
                    new AlertDialog.Builder(this).setTitle(title)
                        .setItems(labels, (dialog, index) -> {
                            if (request == audioSelectionEpoch && foreground) {
                                loadRemoteTrack(client, result.tracks.get(index), key);
                            }
                        })
                        .setNegativeButton(android.R.string.cancel, null)
                        .show();
                });
            } catch (OpenSubsonicClient.ServiceException failure) {
                remoteFailure(request, remoteMessage(failure));
            }
        });
    }

    private void loadRemoteTrack(OpenSubsonicClient client, OpenSubsonicClient.Track track, String key) {
        int request = ++audioSelectionEpoch;
        remoteLibrary.setEnabled(false);
        remoteWorker.execute(() -> {
            MediaDataSource source = null;
            try {
                source = client.source(track, key);
                if (source.getSize() <= 0) throw new IOException("Empty remote audio");
                MediaDataSource ready = source;
                loop.post(() -> {
                    if (!isFinishing() && !isDestroyed()) remoteLibrary.setEnabled(true);
                    if (isFinishing() || isDestroyed() || request != audioSelectionEpoch || !foreground
                            || playback == null) {
                        closeSource(ready);
                        return;
                    }
                    restoreAudio = restoreLyrics = null;
                    playback.openRemote(ready, track.title, new TrackCredits(track.artist, track.album));
                });
            } catch (OpenSubsonicClient.ServiceException failure) {
                closeSource(source);
                remoteFailure(request, remoteMessage(failure));
            } catch (IOException | RuntimeException failure) {
                closeSource(source);
                remoteFailure(request, R.string.remote_library_network);
            }
        });
    }

    private static void closeSource(MediaDataSource source) {
        if (source == null) return;
        try { source.close(); }
        catch (IOException | RuntimeException ignored) { }
    }

    private int remoteMessage(OpenSubsonicClient.ServiceException failure) {
        switch (failure.failure) {
            case CONFIGURATION: return R.string.remote_library_invalid;
            case AUTHENTICATION: return R.string.remote_library_auth;
            case UNSUPPORTED: return R.string.remote_library_unsupported;
            case RATE_LIMIT: return R.string.remote_library_rate;
            case INVALID_REPLY: return R.string.remote_library_response;
            default: return R.string.remote_library_network;
        }
    }

    private void remoteFailure(int request, int message) {
        loop.post(() -> {
            if (isFinishing() || isDestroyed()) return;
            remoteLibrary.setEnabled(true);
            if (request == audioSelectionEpoch && foreground) showRemoteMessage(message);
        });
    }

    private void showRemoteMessage(int message) {
        new AlertDialog.Builder(this)
            .setTitle(R.string.remote_library)
            .setMessage(message)
            .setPositiveButton(android.R.string.ok, null)
            .show();
    }

    private void showLyrics() {
        if (playback == null || !playback.ready() || track == null || lyricTimeline.isEmpty()) return;
        Uri owner = track;
        LrcTimeline timeline = lyricTimeline;
        List<Integer> rows = new ArrayList<>();
        int duration = playback.duration();
        for (int i = 0; i < timeline.cueCount(); i++) {
            if (timeline.cueStartAt(i) < duration && !timeline.textAt(i).isEmpty()) rows.add(i);
        }
        if (rows.isEmpty()) return;
        List<String> labels = new java.util.AbstractList<String>() {
            @Override public int size() { return rows.size(); }
            @Override public String get(int row) {
                int cue = rows.get(row);
                return time((int) timeline.cueStartAt(cue)) + "  " + timeline.textAt(cue);
            }
        };
        android.widget.ArrayAdapter<String> adapter = new android.widget.ArrayAdapter<>(
            this, android.R.layout.simple_list_item_single_choice, labels);
        new AlertDialog.Builder(this).setTitle(R.string.browse_lyrics)
            .setSingleChoiceItems(adapter, rows.indexOf(timeline.activeIndex(playback.position())), (dialog, row) -> {
                dialog.dismiss();
                if (playback != null && playback.ready() && owner.equals(playback.track()) && lyricTimeline == timeline) {
                    seek((int) timeline.cueStartAt(rows.get(row)));
                }
            })
            .setNegativeButton(android.R.string.cancel, null)
            .show();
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
                browseLyrics.setVisibility(View.VISIBLE);
                if (playback != null && track.equals(playback.track())) {
                    playback.setLyrics(selected, result);
                    if (playback.ready()) drawPosition();
                }
            });
        });
    }

    @Override protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        if (request == PICK_AUDIO && result == RESULT_OK && data != null && data.getData() != null) {
            restoreLyrics = restoreAudio = null;
            open(data.getData(), 0);
        } else if (request == PICK_QUEUE && result == RESULT_OK && data != null) {
            restoreLyrics = restoreAudio = null;
            acceptQueue(data);
        } else if (request == PICK_SAVED_PLAYLIST && result == RESULT_OK && data != null) {
            List<Uri> tracks = collectAudio(data, SavedLocalPlaylist.LIMIT);
            if (tracks.isEmpty()) {
                android.widget.Toast.makeText(this,
                    getString(R.string.saved_playlist_limit, SavedLocalPlaylist.LIMIT),
                    android.widget.Toast.LENGTH_LONG).show();
            } else {
                int flags = data.getFlags();
                runPlaylistAction(() -> {
                    savedPlaylist.replace(tracks, flags);
                    onPlaylistUi(() -> notifyPlaylist(R.string.saved_playlist_saved));
                });
            }
        } else if (request == PICK_LYRIC && result == RESULT_OK && data != null && data.getData() != null) {
            loadLyrics(data.getData());
        }
    }

    private void open(Uri selected, int start) {
        if (playback == null) {
            pendingQueue = null;
            pendingTrack = selected;
            pendingPosition = start;
            pendingLyric = null;
            return;
        }
        playback.open(selected, displayName(selected), start);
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
        if (foreground && playback != null) playback.toggle();
    }

    private void seek(int position) {
        if (playback != null) playback.seek(position);
    }

    private void updatePlayback() {
        Uri current = playback == null ? null : playback.track();
        if (!java.util.Objects.equals(track, current)) {
            track = current;
            resetLyrics();
            dragging = false;
            scrubber.setProgress(0);
        }
        if (playback != null && track != null && lyricFile == null && playback.lyricFile() != null) {
            lyricFile = playback.lyricFile();
            lyricTimeline = playback.lyrics();
            lyricStatus.setText(R.string.lyrics_loaded);
        }
        boolean ready = playback != null && playback.ready();
        if (ready && restoreAudio != null && restoreAudio.equals(current)) {
            Uri pending = restoreLyrics;
            restoreAudio = restoreLyrics = null;
            if (pending != null && lyricFile == null) loadLyrics(pending);
        }
        int size = playback == null ? 0 : playback.queuedTracks().size();
        int index = playback == null ? -1 : playback.queueIndex();
        previous.setEnabled(ready && index > 0);
        next.setEnabled(ready && index >= 0 && index + 1 < size);
        queueControls.setVisibility(size > 1 ? View.VISIBLE : View.GONE);
        queuePosition.setVisibility(size > 1 ? View.VISIBLE : View.GONE);
        if (size > 1) {
            String label = getString(R.string.queue_position, index + 1, size);
            queuePosition.setText(label);
            queuePosition.setContentDescription(getString(R.string.queue_open_description, label));
        }
        name.setText(track == null ? getString(R.string.no_audio) : playback.title());
        TrackCredits credits = ready ? playback.credits() : TrackCredits.EMPTY;
        showCredit(artistCredit, credits.artist);
        showCredit(albumCredit, credits.album);
        int message = playback == null ? 0 : playback.status();
        status.setText(message == 0 ? "" : getString(message));
        transport.setEnabled(ready);
        transport.setText(ready && playback.playing() ? R.string.pause : R.string.play);
        scrubber.setMax(ready ? playback.duration() : 0);
        scrubber.setEnabled(ready && playback.duration() > 0);
        pickLyric.setEnabled(ready);
        browseLyrics.setVisibility(ready && !lyricTimeline.isEmpty() ? View.VISIBLE : View.GONE);
        if (ready) drawPosition(); else clock.setText("");
        loop.removeCallbacks(tick);
        if (ready && foreground && playback.playing()) loop.postDelayed(tick, 250);
    }

    private static void showCredit(TextView view, String value) {
        view.setText(value);
        view.setVisibility(value.isEmpty() ? View.GONE : View.VISIBLE);
    }

    private void drawPosition() {
        int position = playback.position();
        if (!dragging) scrubber.setProgress(position);
        clock.setText(getString(R.string.position, time(position), time(playback.duration())));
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

    private void resetLyrics() {
        lyricLoadGeneration++;
        lyricTimeline = LrcTimeline.EMPTY;
        lyricFile = null;
        shownLyric = Integer.MIN_VALUE;
        lyricStatus.setText(R.string.lyrics_optional);
        lyricLine.setText("");
    }

    @Override protected void onResume() {
        super.onResume();
        foreground = true;
        updatePlayback();
    }

    @Override protected void onPause() {
        foreground = false;
        loop.removeCallbacks(tick);
        super.onPause();
    }

    @Override protected void onSaveInstanceState(Bundle out) {
        super.onSaveInstanceState(out);
        Uri audio = track != null ? track : pendingTrack;
        Uri lyrics = lyricFile != null ? lyricFile : pendingLyric;
        if (audio != null && "content".equals(audio.getScheme())) {
            out.putParcelable("track", audio);
            if (lyrics != null) out.putParcelable("lyric", lyrics);
            out.putInt("position", playback == null ? pendingPosition : playback.position());
        }
    }

    @Override protected void onDestroy() {
        loop.removeCallbacks(tick);
        lyricLoadGeneration++;
        lyricReader.shutdownNow();
        queueRequest++;
        queueReader.shutdownNow();
        // A started playlist transaction may finish after rotation; its
        // callback checks the Activity lifecycle before touching any view.
        playlistWorker.shutdown();
        remoteWorker.shutdownNow();
        if (queueDialog != null) queueDialog.dismiss();
        if (playback != null) playback.unobserve(playbackChanged);
        if (bound) unbindService(playerConnection);
        super.onDestroy();
    }
}
