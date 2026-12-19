import type { SongResult } from '../../types';
import { getProviderSongPageUrl } from './songMetadata';
import { openOutsideLink } from '../../utils/system/outsideLink';

export const isYtmPrivateUpload = (song?: SongResult | null): boolean =>
    song?.itemKind === 'private-upload' && song.sourceRef?.kind === 'online' && song.sourceRef.providerId === 'ytm';

/** Accept only the provider-issued watch page for the exact signed-in library item. */
export const getYtmUploadPageUrl = (song: SongResult): string | null => {
    if (!isYtmPrivateUpload(song) || typeof song.id !== 'string' || !/^[\w-]{11}$/.test(song.id)) return null;
    if (song.sourceRef?.mediaId !== song.id) return null;
    const expected = `https://music.youtube.com/watch?v=${song.id}`;
    return getProviderSongPageUrl(song, 'ytm') === expected ? expected : null;
};

/** Opens the official player from an explicit track activation. */
export const playYtmUploadOnYouTubeMusic = async (song: SongResult): Promise<boolean> => {
    const url = getYtmUploadPageUrl(song);
    if (!url) return false;
    await openOutsideLink(url);
    return true;
};
