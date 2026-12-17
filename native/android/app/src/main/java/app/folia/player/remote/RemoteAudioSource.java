package app.folia.player.remote;

import android.media.MediaDataSource;

import java.io.IOException;
import java.util.concurrent.atomic.AtomicReference;

import javax.net.ssl.HttpsURLConnection;

/** Keeps one bounded raw-audio window in RAM. No files or credential-bearing media URI. */
final class RemoteAudioSource extends MediaDataSource {
    private final OpenSubsonicClient client;
    private final String trackId;
    private volatile String key;
    private volatile boolean closed;
    private boolean broken;
    private final AtomicReference<HttpsURLConnection> inFlight = new AtomicReference<>();
    private long size = -1;
    private long first;
    private byte[] window = new byte[0];
    private String validator;

    RemoteAudioSource(OpenSubsonicClient client, String trackId, String key) {
        this.client = client;
        this.trackId = trackId;
        this.key = key;
    }

    @Override public synchronized long getSize() throws IOException {
        if (closed || broken) throw new IOException("Remote audio session unavailable");
        if (size < 0) fetch(0);
        return size;
    }

    @Override public synchronized int readAt(long position, byte[] buffer, int offset, int length) throws IOException {
        if (closed || broken || position < 0 || offset < 0 || length < 0
                || offset > buffer.length - length) throw new IOException("Invalid remote audio request");
        if (length == 0) return 0;
        if (position >= getSize()) return -1;
        if (position < first || position >= first + window.length) fetch(position);
        if (closed) throw new IOException("Remote audio session closed");
        int index = (int) (position - first);
        int copy = Math.min(length, window.length - index);
        System.arraycopy(window, index, buffer, offset, copy);
        return copy;
    }

    private void fetch(long position) throws IOException {
        String secret = key;
        if (closed || secret == null || broken) throw new IOException("Remote audio session unavailable");
        try {
            OpenSubsonicClient.AudioWindow next = client.readWindow(trackId, secret, position,
                OpenSubsonicClient.WINDOW, size, validator, this);
            if (closed) throw new IOException("Remote audio session closed");
            first = position;
            size = next.total;
            window = next.bytes;
            validator = next.validator;
        } catch (IOException failure) {
            broken = true; // No repeated requests after an auth, range or transport failure.
            throw failure;
        }
    }

    void register(HttpsURLConnection connection) throws IOException {
        inFlight.set(connection);
        if (closed) {
            inFlight.compareAndSet(connection, null);
            connection.disconnect();
            throw new IOException("Remote audio session closed");
        }
    }

    void unregister(HttpsURLConnection connection) {
        inFlight.compareAndSet(connection, null);
    }

    @Override public void close() {
        closed = true;
        key = null;
        HttpsURLConnection connection = inFlight.getAndSet(null);
        if (connection != null) connection.disconnect();
    }
}
