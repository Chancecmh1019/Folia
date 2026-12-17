import type { SongResult } from '../../types';
import { getPlaybackSourceRef } from '../../utils/appPlaybackGuards';

const catalogPath = /^\/[a-z\d][a-z\d_-]{0,119}\/[a-z\d][a-z\d_-]{0,179}\/$/i;
export const isHearthisCatalogPath = (value: string): boolean => catalogPath.test(value);
export const isHearthisEmbedId = (value: unknown): value is string => typeof value === 'string' && /^[1-9]\d{0,15}$/.test(value);

export type HearthisPlayer = { pageUrl: string; iframeUrl: string | null };

/** Embed on the provider origin so the creator's domain restrictions still apply. */
export function getHearthisPlayer(song: SongResult): HearthisPlayer | null {
    const ref = getPlaybackSourceRef(song);
    if (ref.kind !== 'online' || ref.providerId !== 'hearthis' || !isHearthisCatalogPath(ref.mediaId)) return null;
    const embed = ref.providerData?.embedId;
    return {
        pageUrl: `https://hearthis.at${ref.mediaId}`,
        iframeUrl: isHearthisEmbedId(embed) ? `https://hearthis.at/embed/${embed}/transparent/` : null,
    };
}
