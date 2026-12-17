package app.folia.player.remote;

import android.media.MediaMetadata;

/** Credits from the selected catalog row, attached only to the committed track. */
public final class TrackCredits {
    public static final TrackCredits EMPTY = new TrackCredits("", "");
    public final String artist;
    public final String album;

    public TrackCredits(String artist, String album) {
        this.artist = artist;
        this.album = album;
    }

    public MediaMetadata metadata(String title, long duration) {
        MediaMetadata.Builder builder = new MediaMetadata.Builder()
            .putString(MediaMetadata.METADATA_KEY_TITLE, title)
            .putLong(MediaMetadata.METADATA_KEY_DURATION, duration);
        if (!artist.isEmpty()) builder.putString(MediaMetadata.METADATA_KEY_ARTIST, artist);
        if (!album.isEmpty()) builder.putString(MediaMetadata.METADATA_KEY_ALBUM, album);
        return builder.build();
    }
}
