package app.folia.player;

import android.content.ContentResolver;
import android.content.Context;
import android.content.Intent;
import android.content.UriPermission;
import android.net.Uri;
import android.util.AtomicFile;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.File;
import java.io.FileNotFoundException;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;

/** One explicit, device-local playlist. Stores read grants, never writes audio. */
final class SavedLocalPlaylist {
    static final int LIMIT = 32;
    private static final int MAX_URI_LENGTH = 4096;
    private static final int MAX_RECORD_BYTES = 2 * 1024 * 1024;
    private static final int READ = Intent.FLAG_GRANT_READ_URI_PERMISSION;
    private static final Object LOCK = new Object();
    private final AtomicFile file;
    private final ContentResolver resolver;

    SavedLocalPlaylist(Context context) {
        file = new AtomicFile(new File(context.getNoBackupFilesDir(), "saved-local-playlist-v1.json"));
        resolver = context.getContentResolver();
    }

    static final class Snapshot {
        final List<Uri> available;
        final int missing;
        Snapshot(List<Uri> available, int missing) {
            this.available = Collections.unmodifiableList(available);
            this.missing = missing;
        }
    }

    private static final class Record {
        final List<Uri> tracks;
        final Set<Uri> owned;
        final Set<Uri> cleanup;
        Record(List<Uri> tracks, Set<Uri> owned, Set<Uri> cleanup) {
            this.tracks = tracks;
            this.owned = owned;
            this.cleanup = cleanup;
        }
    }

    Snapshot load() throws IOException {
        synchronized (LOCK) {
            Record saved = recover(read());
            Set<Uri> readable = readGrants();
            List<Uri> available = new ArrayList<>();
            for (Uri track : saved.tracks) {
                if (readable.contains(track) && canOpen(track)) available.add(track);
            }
            return new Snapshot(available, saved.tracks.size() - available.size());
        }
    }

    void replace(List<Uri> selection, int resultFlags) throws IOException {
        if ((resultFlags & READ) == 0 || selection.isEmpty() || selection.size() > LIMIT) {
            throw new IOException("Invalid read-only playlist selection");
        }
        List<Uri> tracks = new ArrayList<>(new LinkedHashSet<>(selection));
        for (Uri uri : tracks) validate(uri);
        synchronized (LOCK) {
            Record previous = recover(read());
            Set<Uri> current = readGrants();
            Set<Uri> acquiring = new LinkedHashSet<>(tracks);
            acquiring.removeAll(current);
            if (!acquiring.isEmpty() && (resultFlags & Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION) == 0) {
                throw new IOException("Document picker did not grant persistent access");
            }
            // Journal only grants that did not already exist. A process death partway
            // through acquiring them rolls back to the original playlist on next use.
            if (!acquiring.isEmpty()) write(new Record(previous.tracks, previous.owned, acquiring));
            try {
                for (Uri uri : acquiring) resolver.takePersistableUriPermission(uri, READ);
                if (!readGrants().containsAll(tracks)) throw new IOException("Playlist file permission is missing");
                Set<Uri> owned = new LinkedHashSet<>(previous.owned);
                owned.retainAll(tracks);
                owned.addAll(acquiring);
                Set<Uri> cleanup = new LinkedHashSet<>(previous.owned);
                cleanup.removeAll(tracks);
                write(new Record(tracks, owned, cleanup));
            } catch (RuntimeException | IOException failure) {
                // The journal is authoritative, including when a write failed after
                // the operating system received it. Never guess which list committed.
                try {
                    recover(read());
                } catch (IOException | RuntimeException recovery) {
                    failure.addSuppressed(recovery);
                }
                throw new IOException("Unable to save playlist", failure);
            }
            // The new playlist is already committed. Retry any deferred grant
            // cleanup on load rather than reporting that the playlist was not saved.
            finishCleanup();
        }
    }

    void clear() throws IOException {
        synchronized (LOCK) {
            Record saved = recover(read());
            write(new Record(Collections.emptyList(), Collections.emptySet(), saved.owned));
            finishCleanup();
        }
    }

    private void finishCleanup() {
        try {
            recover(read());
        } catch (IOException | RuntimeException ignored) {
            // The committed journal preserves the work for next time.
        }
    }

    private boolean canOpen(Uri track) {
        try (android.content.res.AssetFileDescriptor descriptor = resolver.openAssetFileDescriptor(track, "r")) {
            return descriptor != null;
        } catch (IOException | RuntimeException inaccessible) {
            return false;
        }
    }

    private Set<Uri> readGrants() {
        Set<Uri> result = new LinkedHashSet<>();
        for (UriPermission permission : resolver.getPersistedUriPermissions()) {
            if (permission.isReadPermission()) result.add(permission.getUri());
        }
        return result;
    }

    private Record recover(Record record) throws IOException {
        if (record.cleanup.isEmpty()) return record;
        Set<Uri> pending = new LinkedHashSet<>(record.cleanup);
        // Only explicitly journaled grants are released. A previously saved
        // document can appear here if its old grant had already been revoked.
        pending.retainAll(readGrants());
        for (Uri uri : new ArrayList<>(pending)) {
            try {
                resolver.releasePersistableUriPermission(uri, READ);
                pending.remove(uri);
            } catch (SecurityException ignored) {
                // It may already have been revoked; confirmed below.
            }
        }
        pending.retainAll(readGrants());
        Record cleaned = new Record(record.tracks, record.owned, pending);
        if (!pending.equals(record.cleanup)) write(cleaned);
        if (!pending.isEmpty()) throw new IOException("Still clearing a previous playlist permission");
        return cleaned;
    }

    private Record read() throws IOException {
        try (InputStream stream = file.openRead()) {
            java.io.ByteArrayOutputStream data = new java.io.ByteArrayOutputStream();
            byte[] buffer = new byte[4096];
            int count;
            while ((count = stream.read(buffer)) != -1) {
                if (data.size() + count > MAX_RECORD_BYTES) throw new IOException("Oversized playlist");
                data.write(buffer, 0, count);
            }
            JSONObject json = new JSONObject(new String(data.toByteArray(), StandardCharsets.UTF_8));
            List<Uri> tracks = decode(json.getJSONArray("tracks"));
            Set<Uri> owned = new LinkedHashSet<>(decode(json.getJSONArray("owned")));
            if (!tracks.containsAll(owned)) throw new IOException("Playlist ownership does not match its tracks");
            return new Record(tracks, owned, new LinkedHashSet<>(decode(json.getJSONArray("cleanup"))));
        } catch (FileNotFoundException missing) {
            // Do not overwrite a playlist that exists but is inaccessible.
            File target = file.getBaseFile();
            if (target.exists() || new File(target.getPath() + ".bak").exists()) throw missing;
            return new Record(Collections.emptyList(), Collections.emptySet(), Collections.emptySet());
        } catch (JSONException invalid) {
            throw new IOException("Invalid playlist record", invalid);
        }
    }

    private void write(Record record) throws IOException {
        byte[] bytes;
        try {
            bytes = new JSONObject()
                .put("tracks", encode(record.tracks))
                .put("owned", encode(record.owned))
                .put("cleanup", encode(record.cleanup))
                .toString().getBytes(StandardCharsets.UTF_8);
        } catch (JSONException invalid) {
            throw new IOException("Unable to encode playlist", invalid);
        }
        if (bytes.length > MAX_RECORD_BYTES) throw new IOException("Oversized playlist");
        FileOutputStream output = file.startWrite();
        try {
            output.write(bytes);
            file.finishWrite(output);
        } catch (IOException | RuntimeException failure) {
            file.failWrite(output);
            throw failure;
        }
        // AtomicFile.finishWrite may log filesystem errors rather than throw.
        Record confirmed = read();
        if (!record.tracks.equals(confirmed.tracks) || !record.owned.equals(confirmed.owned)
                || !record.cleanup.equals(confirmed.cleanup)) {
            throw new IOException("Playlist update was not committed");
        }
    }

    private static JSONArray encode(Iterable<Uri> values) {
        JSONArray result = new JSONArray();
        for (Uri uri : values) result.put(uri.toString());
        return result;
    }

    private static List<Uri> decode(JSONArray values) throws JSONException, IOException {
        if (values.length() > LIMIT) throw new IOException("Too many playlist entries");
        Set<Uri> uris = new LinkedHashSet<>();
        for (int index = 0; index < values.length(); index++) {
            String raw = values.getString(index);
            if (raw.length() > MAX_URI_LENGTH) throw new IOException("Oversized playlist URI");
            Uri uri = Uri.parse(raw);
            validate(uri);
            if (!uris.add(uri)) throw new IOException("Duplicate playlist URI");
        }
        return new ArrayList<>(uris);
    }

    private static void validate(Uri uri) throws IOException {
        if (uri == null || !"content".equals(uri.getScheme()) || uri.getAuthority() == null
                || uri.toString().length() > MAX_URI_LENGTH) {
            throw new IOException("Not a supported audio document URI");
        }
    }
}
