package app.folia.player.remote;

import android.app.Activity;
import android.app.Instrumentation;
import android.media.MediaDataSource;
import android.media.MediaPlayer;
import android.os.Bundle;
import android.os.SystemClock;
import android.util.Base64;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.security.KeyStore;
import java.security.cert.Certificate;
import java.security.cert.CertificateFactory;
import java.util.List;

import javax.net.ssl.HttpsURLConnection;
import javax.net.ssl.SSLContext;
import javax.net.ssl.SSLSocketFactory;
import javax.net.ssl.TrustManagerFactory;

/** Runs inside the debug test APK only. Scoped trust is for a generated loopback fixture. */
public final class RemoteTransportProbe extends Instrumentation {
    private static final String KEY = "fixture-dev-key";
    private Bundle options;

    @Override public void onCreate(Bundle arguments) {
        super.onCreate(arguments);
        options = arguments;
        start();
    }

    @Override public void onStart() {
        Bundle receipt = new Bundle();
        SSLSocketFactory original = HttpsURLConnection.getDefaultSSLSocketFactory();
        try {
            int port = Integer.parseInt(options.getString("port", ""));
            require(port > 0 && port < 65536, "invalid fixture port");
            String loopback = "https://127.0.0.1:" + port;
            OpenSubsonicClient live = new OpenSubsonicClient(loopback + "/music");
            expect(OpenSubsonicClient.Failure.NETWORK, live::checkSupport);
            trustFixture(options.getString("ca", ""));
            live.checkSupport();
            List<OpenSubsonicClient.Track> rows = live.search("Native fixture", KEY);
            require(rows.size() == 1 && "Folia CI".equals(rows.get(0).artist) && rows.get(0).duration == 18,
                "catalog fields or exclusion rules failed");
            require(live.search("empty", KEY).isEmpty(), "missing track not reported as empty");
            List<OpenSubsonicClient.Playlist> playlists = live.playlists(KEY);
            require(playlists.size() == 2 && "Authorized fixture".equals(playlists.get(0).name),
                "authorized playlist was not returned");
            OpenSubsonicClient.PlaylistRows playlist = live.playlistTracks(playlists.get(0), KEY);
            require(!playlist.truncated && playlist.tracks.size() == 3
                && "Other track".equals(playlist.tracks.get(0).title)
                && playlist.tracks.get(1).id.equals(rows.get(0).id)
                && playlist.tracks.get(1).id.equals(playlist.tracks.get(2).id),
                "playlist entry order, duplicates, or video filtering failed");
            require(live.playlistTracks(playlists.get(1), KEY).tracks.isEmpty(), "empty playlist was not empty");
            expect(OpenSubsonicClient.Failure.AUTHENTICATION, () -> live.playlists("bad-fixture-key"));
            OpenSubsonicClient unbound = new OpenSubsonicClient(loopback + "/music");
            expect(OpenSubsonicClient.Failure.CONFIGURATION, () -> unbound.playlistTracks(playlists.get(0), KEY));
            android.media.MediaMetadata metadata = new TrackCredits(rows.get(0).artist, rows.get(0).album)
                .metadata(rows.get(0).title, 18_000);
            require("Folia CI".equals(metadata.getString(android.media.MediaMetadata.METADATA_KEY_ARTIST))
                && "Local".equals(metadata.getString(android.media.MediaMetadata.METADATA_KEY_ALBUM)),
                "selected catalog credits were not carried into system metadata");
            android.media.MediaMetadata local = TrackCredits.EMPTY.metadata("Local file", 20_000);
            require(!local.containsKey(android.media.MediaMetadata.METADATA_KEY_ARTIST)
                && !local.containsKey(android.media.MediaMetadata.METADATA_KEY_ALBUM),
                "empty local credits did not clear catalog metadata");
            expect(OpenSubsonicClient.Failure.AUTHENTICATION, () -> live.search("Native fixture", "bad-fixture-key"));
            OpenSubsonicClient redirected = new OpenSubsonicClient(loopback + "/redirect");
            expect(OpenSubsonicClient.Failure.NETWORK, () -> redirected.search("Native fixture", KEY));
            OpenSubsonicClient limited = new OpenSubsonicClient(loopback + "/limited");
            expect(OpenSubsonicClient.Failure.RATE_LIMIT, () -> limited.search("Native fixture", KEY));
            expect(OpenSubsonicClient.Failure.CONFIGURATION, () -> redirected.source(rows.get(0), KEY));
            rangeFailure(loopback + "/ignores-range", OpenSubsonicClient.Failure.UNSUPPORTED);
            rangeFailure(loopback + "/wrong-range", OpenSubsonicClient.Failure.INVALID_REPLY);

            try (MediaDataSource source = live.source(rows.get(0), KEY)) {
                long size = source.getSize();
                require(size == 288044, "wrong original WAV size");
                byte[] buffer = new byte[64];
                require(source.readAt(0, buffer, 0, 64) == 64 && buffer[0] == 'R' && buffer[1] == 'I',
                    "the original WAV header did not arrive");
                require(source.readAt(230000, buffer, 0, 64) == 64, "random byte range failed");
                require(source.readAt(size, buffer, 0, 64) == -1, "remote end-of-file mismatch");
            }
            MediaPlayer player = new MediaPlayer();
            try (MediaDataSource source = live.source(playlist.tracks.get(1), KEY)) {
                try {
                    player.setDataSource(source);
                    player.prepare();
                    require(player.getDuration() >= 17500 && player.getDuration() <= 18500, "wrong media duration");
                    player.seekTo(10500, MediaPlayer.SEEK_CLOSEST);
                    player.start();
                    long deadline = SystemClock.elapsedRealtime() + 7000;
                    int position;
                    do {
                        SystemClock.sleep(100);
                        position = player.getCurrentPosition();
                    } while (position < 11000 && SystemClock.elapsedRealtime() < deadline);
                    require(player.isPlaying() && position >= 11000 && position < 17500, "native remote seek/play failed");
                    player.pause();
                    require(!player.isPlaying(), "native remote pause failed");
                } finally {
                    player.release();
                }
            }
            receipt.putString("folia_result", "PASS TLS validation, synthetic auth/refusal, redirect blocking, bounded original WAV ranges, native seek/play/pause from an authorized playlist");
            finish(Activity.RESULT_OK, receipt);
        } catch (Throwable failure) {
            receipt.putString("folia_result", "FAIL " + failure.getClass().getSimpleName() + ": " + failure.getMessage());
            finish(Activity.RESULT_CANCELED, receipt);
        } finally {
            HttpsURLConnection.setDefaultSSLSocketFactory(original);
        }
    }

    private static void rangeFailure(String server, OpenSubsonicClient.Failure reason) throws Exception {
        OpenSubsonicClient client = new OpenSubsonicClient(server);
        List<OpenSubsonicClient.Track> tracks = client.search("Native fixture", KEY);
        try (MediaDataSource source = client.source(tracks.get(0), KEY)) {
            expect(reason, source::getSize);
        }
    }

    private static void trustFixture(String derBase64) throws Exception {
        require(!derBase64.isEmpty() && derBase64.length() <= 4096, "invalid fixture certificate");
        byte[] der = Base64.decode(derBase64, Base64.DEFAULT);
        Certificate ca = CertificateFactory.getInstance("X.509").generateCertificate(new ByteArrayInputStream(der));
        KeyStore trusted = KeyStore.getInstance(KeyStore.getDefaultType());
        trusted.load(null, null);
        trusted.setCertificateEntry("folia-loopback-ca", ca);
        TrustManagerFactory managers = TrustManagerFactory.getInstance(TrustManagerFactory.getDefaultAlgorithm());
        managers.init(trusted);
        SSLContext tls = SSLContext.getInstance("TLS");
        tls.init(null, managers.getTrustManagers(), null);
        // Do not change hostname verification. This process trusts only the generated
        // fixture CA during instrumentation; neither production nor debug app ships it.
        HttpsURLConnection.setDefaultSSLSocketFactory(tls.getSocketFactory());
    }

    private interface Operation { void run() throws Exception; }

    private static void expect(OpenSubsonicClient.Failure failure, Operation action) throws Exception {
        try {
            action.run();
            throw new AssertionError("expected " + failure);
        } catch (OpenSubsonicClient.ServiceException actual) {
            require(actual.failure == failure, "expected " + failure + ", got " + actual.failure);
        }
    }

    private static void require(boolean okay, String failure) throws IOException {
        if (!okay) throw new IOException(failure);
    }
}
