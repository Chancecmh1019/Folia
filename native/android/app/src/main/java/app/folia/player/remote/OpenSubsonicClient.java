package app.folia.player.remote;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.URI;
import java.net.URISyntaxException;
import java.net.URL;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import javax.net.ssl.HttpsURLConnection;

/** User-selected authorized library, never a guest catalog or Folia-operated proxy. */
public final class OpenSubsonicClient {
    private static final int MAX_JSON_BYTES = 512 * 1024;
    private static final int MAX_SONGS = 30;
    private static final String RESPONSE = "subsonic-response";
    private final URI base;

    public enum Failure { CONFIGURATION, AUTHENTICATION, UNSUPPORTED, RATE_LIMIT, NETWORK, INVALID_REPLY }
    static final int WINDOW = 128 * 1024;
    private static final java.util.regex.Pattern RANGE = java.util.regex.Pattern.compile("bytes ([0-9]{1,12})-([0-9]{1,12})/([0-9]{1,12})");

    public static final class ServiceException extends IOException {
        public final Failure failure;
        private ServiceException(Failure failure) {
            super(failure.name());
            this.failure = failure;
        }
    }

    public static final class Track {
        public final String id;
        public final String title;
        public final String artist;
        public final String album;
        public final int duration;
        private final URI owner;
        private Track(URI owner, String id, String title, String artist, String album, int duration) {
            this.owner = owner;
            this.id = id;
            this.title = title;
            this.artist = artist;
            this.album = album;
            this.duration = duration;
        }
    }

    public static final class Playlist {
        public final String id;
        public final String name;
        public final int songCount;
        private final URI owner;
        private Playlist(URI owner, String id, String name, int songCount) {
            this.owner = owner;
            this.id = id;
            this.name = name;
            this.songCount = songCount;
        }
    }

    public static final class PlaylistRows {
        public final List<Track> tracks;
        public final boolean truncated;
        private PlaylistRows(List<Track> tracks, boolean truncated) {
            this.tracks = tracks;
            this.truncated = truncated;
        }
    }

    public OpenSubsonicClient(String address) throws ServiceException {
        try {
            if (address == null || address.length() > 2048) throw new URISyntaxException("", "");
            URI chosen = new URI(address.trim());
            if (!"https".equalsIgnoreCase(chosen.getScheme()) || chosen.getHost() == null
                    || chosen.getRawUserInfo() != null || chosen.getRawQuery() != null
                    || chosen.getRawFragment() != null || chosen.getPort() > 65535 || chosen.getPort() == 0
                    || !chosen.normalize().equals(chosen)) {
                throw new URISyntaxException("", "");
            }
            // Keep a user-configured reverse-proxy prefix. No server-controlled URI is ever used.
            base = new URI("https", null, chosen.getHost(), chosen.getPort(), chosen.getPath(),
                null, null);
        } catch (IllegalArgumentException | URISyntaxException invalid) {
            throw new ServiceException(Failure.CONFIGURATION);
        }
    }

    /** Check explicit support without sending a credential. Call once when adding a server. */
    public void checkSupport() throws ServiceException {
        JSONObject result = json("getOpenSubsonicExtensions", Collections.emptyMap());
        JSONArray extensions = result.optJSONArray("openSubsonicExtensions");
        boolean apiKey = false;
        boolean formPost = false;
        if (extensions != null) {
            for (int i = 0; i < Math.min(extensions.length(), 64); i++) {
                JSONObject extension = extensions.optJSONObject(i);
                if (extension == null) continue;
                String name = extension.optString("name");
                if ("apiKeyAuthentication".equals(name)) apiKey = hasVersionOne(extension);
                if ("formPost".equals(name)) formPost = hasVersionOne(extension);
            }
        }
        if (!apiKey || !formPost) throw new ServiceException(Failure.UNSUPPORTED);
    }

    private static boolean hasVersionOne(JSONObject extension) {
        JSONArray versions = extension.optJSONArray("versions");
        if (versions == null) return false;
        for (int i = 0; i < Math.min(versions.length(), 10); i++) {
            if (versions.optInt(i, 0) == 1) return true;
        }
        return false;
    }

    /** Never stores authorization or retries incorrect credentials. */
    public List<Track> search(String query, String owningServerKey) throws ServiceException {
        if (query == null || query.trim().isEmpty() || query.length() > 200) {
            throw new ServiceException(Failure.CONFIGURATION);
        }
        Map<String, String> fields = authenticated(owningServerKey);
        fields.put("query", query.trim());
        fields.put("artistCount", "0");
        fields.put("albumCount", "0");
        fields.put("songCount", String.valueOf(MAX_SONGS));
        JSONObject result = json("search3", fields).optJSONObject("searchResult3");
        if (result == null) throw new ServiceException(Failure.INVALID_REPLY);
        return parseTracks(result, "song", MAX_SONGS);
    }

    /** Lists playlists visible to this account. No username override or server writes. */
    public List<Playlist> playlists(String apiKey) throws ServiceException {
        JSONObject response = json("getPlaylists", authenticated(apiKey)).optJSONObject("playlists");
        if (response == null) throw new ServiceException(Failure.INVALID_REPLY);
        JSONArray rows = optionalArray(response, "playlist");
        if (rows == null) return Collections.emptyList();
        List<Playlist> available = new ArrayList<>();
        for (int i = 0; i < Math.min(50, rows.length()); i++) {
            JSONObject entry = rows.optJSONObject(i);
            if (entry == null) continue;
            String id = text(entry, "id", 240);
            String name = text(entry, "name", 240);
            if (id.isEmpty() || name.isEmpty()) continue;
            available.add(new Playlist(base, id, name, Math.max(0, entry.optInt("songCount", 0))));
        }
        if (rows.length() > 0 && available.isEmpty()) throw new ServiceException(Failure.INVALID_REPLY);
        return Collections.unmodifiableList(available);
    }

    /** Resolves an issued playlist row on the same session and preserves server ordering. */
    public PlaylistRows playlistTracks(Playlist selected, String apiKey) throws ServiceException {
        if (selected == null || selected.owner != base) throw new ServiceException(Failure.CONFIGURATION);
        Map<String, String> fields = authenticated(apiKey);
        fields.put("id", selected.id);
        JSONObject response = json("getPlaylist", fields).optJSONObject("playlist");
        if (response == null || !selected.id.equals(text(response, "id", 240))) {
            throw new ServiceException(Failure.INVALID_REPLY);
        }
        JSONArray rows = optionalArray(response, "entry");
        if (rows == null) return new PlaylistRows(Collections.emptyList(), false);
        return new PlaylistRows(parseTracks(response, "entry", 100), rows.length() > 100);
    }

    private static JSONArray optionalArray(JSONObject result, String key) throws ServiceException {
        JSONArray rows = result.optJSONArray(key);
        if (rows == null && result.has(key) && !result.isNull(key)) {
            throw new ServiceException(Failure.INVALID_REPLY);
        }
        return rows;
    }

    private List<Track> parseTracks(JSONObject result, String key, int limit) throws ServiceException {
        JSONArray songs = optionalArray(result, key);
        if (songs == null) return Collections.emptyList();
        List<Track> tracks = new ArrayList<>();
        for (int i = 0; i < Math.min(limit, songs.length()); i++) {
            JSONObject item = songs.optJSONObject(i);
            if (item == null || item.optBoolean("isDir", false) || item.optBoolean("isVideo", false)) continue;
            String id = text(item, "id", 240);
            String title = text(item, "title", 240);
            if (id.isEmpty() || title.isEmpty()) continue;
            tracks.add(new Track(base, id, title, text(item, "artist", 240), text(item, "album", 240),
                Math.max(0, item.optInt("duration", 0))));
        }
        if (songs.length() > 0 && tracks.isEmpty()) throw new ServiceException(Failure.INVALID_REPLY);
        return Collections.unmodifiableList(tracks);
    }

    static final class AudioWindow {
        final byte[] bytes;
        final long total;
        final String validator;
        AudioWindow(byte[] bytes, long total, String validator) {
            this.bytes = bytes;
            this.total = total;
            this.validator = validator;
        }
    }

    /** Opens only an issued search row, using the server the user chose. */
    public android.media.MediaDataSource source(Track track, String apiKey) throws ServiceException {
        if (track == null || track.owner != base || track.id.isEmpty()) {
            throw new ServiceException(Failure.CONFIGURATION);
        }
        authenticated(apiKey);
        return new RemoteAudioSource(this, track.id, apiKey);
    }

    AudioWindow readWindow(String id, String apiKey, long start, int limit, long expectedSize,
                           String expectedValidator, RemoteAudioSource receiver) throws ServiceException {
        if (start < 0 || start > 999_999_999_999L || limit < 1 || limit > WINDOW) {
            throw new ServiceException(Failure.INVALID_REPLY);
        }
        HttpsURLConnection connection = null;
        try {
            connection = request("POST", "stream");
            receiver.register(connection);
            connection.setRequestProperty("Accept-Encoding", "identity");
            connection.setRequestProperty("Range", "bytes=" + start + "-" + (start + limit - 1));
            if (expectedValidator != null && !expectedValidator.isEmpty()) {
                connection.setRequestProperty("If-Range", expectedValidator);
            }
            Map<String, String> form = authenticated(apiKey);
            form.put("id", id);
            form.put("format", "raw");
            form.put("c", "Folia");
            form.put("v", "1.16.1");
            form.put("f", "json");
            writeForm(connection, form);
            int code = connection.getResponseCode();
            requireSuccess(code);
            if (code != 206) {
                // Do not silently download a complete file from a server which
                // ignores byte ranges or hands us a transcoded stream.
                throw new ServiceException(Failure.UNSUPPORTED);
            }
            String type = connection.getContentType();
            if (type == null || !type.toLowerCase(java.util.Locale.ROOT).startsWith("audio/")) {
                throw new ServiceException(Failure.INVALID_REPLY);
            }
            String header = connection.getHeaderField("Content-Range");
            java.util.regex.Matcher range = RANGE.matcher(header == null ? "" : header);
            if (!range.matches()) throw new ServiceException(Failure.INVALID_REPLY);
            long first = Long.parseLong(range.group(1));
            long last = Long.parseLong(range.group(2));
            long total = Long.parseLong(range.group(3));
            if (first != start || last != Math.min(total - 1, start + limit - 1) || last < first
                    || (expectedSize >= 0 && total != expectedSize)
                    || connection.getContentLengthLong() != last - first + 1) {
                throw new ServiceException(Failure.INVALID_REPLY);
            }
            String validator = connection.getHeaderField("ETag");
            if (validator == null || validator.startsWith("W/")) {
                validator = connection.getHeaderField("Last-Modified");
            }
            if (validator != null && (validator.length() > 128 || validator.indexOf('\r') >= 0
                    || validator.indexOf('\n') >= 0)) {
                throw new ServiceException(Failure.INVALID_REPLY);
            }
            if (expectedValidator != null && !expectedValidator.equals(validator)) {
                throw new ServiceException(Failure.INVALID_REPLY);
            }
            byte[] bytes = new byte[(int) (last - first + 1)];
            try (InputStream input = connection.getInputStream()) {
                for (int offset = 0; offset < bytes.length;) {
                    int count = input.read(bytes, offset, bytes.length - offset);
                    if (count <= 0) throw new ServiceException(Failure.INVALID_REPLY);
                    offset += count;
                }
            }
            return new AudioWindow(bytes, total, validator);
        } catch (ServiceException known) {
            throw known;
        } catch (IOException | RuntimeException failed) {
            throw new ServiceException(Failure.NETWORK);
        } finally {
            if (connection != null) {
                receiver.unregister(connection);
                connection.disconnect();
            }
        }
    }

    private static String text(JSONObject item, String field, int max) {
        Object raw = item.opt(field);
        if (!(raw instanceof String)) return "";
        String value = ((String) raw).trim();
        return value.length() <= max ? value : "";
    }

    private static Map<String, String> authenticated(String apiKey) throws ServiceException {
        if (apiKey == null || apiKey.isEmpty() || apiKey.length() > 240
                || !apiKey.matches("[A-Za-z0-9_-]+")) {
            throw new ServiceException(Failure.CONFIGURATION);
        }
        Map<String, String> fields = new LinkedHashMap<>();
        fields.put("apiKey", apiKey);
        return fields;
    }

    private URL endpoint(String name) throws IOException {
        String path = base.getPath();
        if (!path.endsWith("/")) path += "/";
        try {
            return new URI("https", null, base.getHost(), base.getPort(), path + "rest/" + name,
                null, null).toURL();
        } catch (URISyntaxException impossible) {
            throw new ServiceException(Failure.CONFIGURATION);
        }
    }

    private HttpsURLConnection request(String method, String endpoint) throws IOException {
        HttpsURLConnection request = (HttpsURLConnection) endpoint(endpoint).openConnection();
        request.setInstanceFollowRedirects(false);
        request.setRequestMethod(method);
        request.setConnectTimeout(7000);
        request.setReadTimeout(10000);
        request.setUseCaches(false);
        request.setRequestProperty("Cache-Control", "no-store");
        request.setRequestProperty("User-Agent", "Folia/0.0.1");
        return request;
    }

    private JSONObject json(String action, Map<String, String> fields) throws ServiceException {
        HttpsURLConnection request = null;
        try {
            boolean capability = "getOpenSubsonicExtensions".equals(action);
            // Capability request is anonymous; form POST keeps the key out of URLs,
            // media framework URI logs and reverse-proxy access-log request lines.
            if (capability) {
                URL anonymous = new URL(endpoint(action).toExternalForm() + "?f=json");
                request = (HttpsURLConnection) anonymous.openConnection();
                request.setInstanceFollowRedirects(false);
                request.setConnectTimeout(7000);
                request.setReadTimeout(10000);
                request.setUseCaches(false);
                request.setRequestProperty("Cache-Control", "no-store");
            } else {
                request = request("POST", action);
                Map<String, String> form = new LinkedHashMap<>(fields);
                form.put("f", "json");
                form.put("v", "1.16.1");
                form.put("c", "Folia");
                writeForm(request, form);
            }
            int code = request.getResponseCode();
            requireSuccess(code);
            String type = request.getContentType();
            if (type == null || !type.toLowerCase(java.util.Locale.ROOT).startsWith("application/json")) {
                throw new ServiceException(Failure.INVALID_REPLY);
            }
            long advertised = request.getContentLengthLong();
            if (advertised > MAX_JSON_BYTES) throw new ServiceException(Failure.INVALID_REPLY);
            try (InputStream response = request.getInputStream()) {
                ByteArrayOutputStream body = new ByteArrayOutputStream();
                byte[] buffer = new byte[4096];
                int count;
                while ((count = response.read(buffer)) != -1) {
                    if (body.size() + count > MAX_JSON_BYTES) throw new ServiceException(Failure.INVALID_REPLY);
                    body.write(buffer, 0, count);
                }
                JSONObject result = new JSONObject(new String(body.toByteArray(), StandardCharsets.UTF_8))
                    .optJSONObject(RESPONSE);
                if (result == null) throw new ServiceException(Failure.INVALID_REPLY);
                if (!"ok".equals(result.optString("status"))) {
                    JSONObject error = result.optJSONObject("error");
                    int remoteCode = error == null ? 0 : error.optInt("code", 0);
                    if (remoteCode >= 40 && remoteCode <= 44) throw new ServiceException(Failure.AUTHENTICATION);
                    if (remoteCode == 50) throw new ServiceException(Failure.AUTHENTICATION);
                    throw new ServiceException(Failure.INVALID_REPLY);
                }
                return result;
            }
        } catch (ServiceException known) {
            throw known;
        } catch (JSONException invalid) {
            throw new ServiceException(Failure.INVALID_REPLY);
        } catch (IOException | RuntimeException network) {
            // Do not expose provider messages, URLs, form data, or exception cause.
            throw new ServiceException(Failure.NETWORK);
        } finally {
            if (request != null) request.disconnect();
        }
    }

    private static void requireSuccess(int code) throws ServiceException {
        if (code == 401 || code == 403) throw new ServiceException(Failure.AUTHENTICATION);
        if (code == 429) throw new ServiceException(Failure.RATE_LIMIT);
        if (code < 200 || code >= 300) throw new ServiceException(Failure.NETWORK);
    }

    private static void writeForm(HttpsURLConnection request, Map<String, String> form) throws IOException {
        StringBuilder encoded = new StringBuilder();
        for (Map.Entry<String, String> field : form.entrySet()) {
            if (encoded.length() != 0) encoded.append('&');
            encoded.append(URLEncoder.encode(field.getKey(), "UTF-8")).append('=')
                .append(URLEncoder.encode(field.getValue(), "UTF-8"));
        }
        byte[] bytes = encoded.toString().getBytes(StandardCharsets.UTF_8);
        request.setDoOutput(true);
        request.setRequestProperty("Content-Type", "application/x-www-form-urlencoded");
        request.setFixedLengthStreamingMode(bytes.length);
        try (OutputStream output = request.getOutputStream()) {
            output.write(bytes);
        }
    }
}
