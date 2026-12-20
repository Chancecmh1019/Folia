import { invokeModRpc, isModsBridgeAvailable } from '../../mods/ipc';
import type { SongResult } from '../../types';
import { getProviderSongPageUrl } from './songMetadata';
import { openOutsideLink } from '../../utils/system/outsideLink';

export const isYtmPrivateUpload = (song?: SongResult | null): boolean =>
    song?.itemKind === 'private-upload' && song.sourceRef?.kind === 'online' && song.sourceRef.providerId === 'ytm';

/** A transient read failure for the signed-in uploads collection, not an empty list or expired sign-in. */
export const isYtmUploadsReadFailure = (
    collection: { source?: string; providerId?: string; type?: string; id?: string | number } | null | undefined,
    cause: unknown,
): boolean => {
    if (collection?.source !== 'online' || collection.providerId !== 'ytm' || collection.type !== 'cloud'
        || typeof collection.id !== 'string' || !collection.id.startsWith('ytm-uploads:') || !(cause instanceof Error)) return false;
    const { code } = cause as Error & { code?: string };
    return code === 'unavailable' && cause.message === 'YouTube Music did not answer as the account';
};

/** Accept only the provider-issued watch page for the exact signed-in library item. */
export const getYtmUploadPageUrl = (song: SongResult): string | null => {
    if (!isYtmPrivateUpload(song) || typeof song.id !== 'string' || !/^[\w-]{11}$/.test(song.id)) return null;
    if (song.sourceRef?.mediaId !== song.id) return null;
    const expected = `https://music.youtube.com/watch?v=${song.id}`;
    return getProviderSongPageUrl(song, 'ytm') === expected ? expected : null;
};

export const openUploadPlayer = async (url: string): Promise<void> => {
    const id = /^https:\/\/music\.youtube\.com\/watch\?v=([\w-]{11})$/.exec(url)?.[1];
    if (!id) throw new Error('Invalid upload URL');
    if (!isModsBridgeAvailable()) return openOutsideLink(url);
    const reply = await invokeModRpc('ytm', 'request', ['play_upload', { id }]);
    if (!reply.ok || !(reply.result as { ok?: boolean })?.ok) throw new Error('Upload player unavailable');
};

/** Opens the official player from an explicit track activation. */
export const playYtmUploadOnYouTubeMusic = async (song: SongResult): Promise<boolean> => {
    const url = getYtmUploadPageUrl(song);
    if (!url) return false;
    await openUploadPlayer(url);
    return true;
};
