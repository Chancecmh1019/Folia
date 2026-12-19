import type { GuestAudioEnv } from './guestAudio';

/** Only public, independently verified noncommercial QA audio. No proxy, credentials, or audio files in Git. */
export const LICENSED_PREVIEW_ORIGIN = 'https://folia-native-audio-qa.folia-one.pages.dev';
export const LICENSED_PR123_PREVIEW_ORIGIN = 'https://engineering-ytmusic-api-isol.folia-one.pages.dev';
const allowedOrigins = new Set([LICENSED_PREVIEW_ORIGIN, LICENSED_PR123_PREVIEW_ORIGIN]);
const artist = 'Nine Inch Nails';
const album = 'The Slip';
const tracks = [
    ['01', '999,999', '999999', 85133],
    ['02', '1,000,000', '1000000', 236199],
    ['03', 'Letting You', 'Letting_You', 229512],
    ['04', 'Discipline', 'Discipline', 259187],
    ['05', 'Echoplex', 'Echoplex', 285231],
    ['06', 'Head Down', 'Head_Down', 295471],
    ['07', 'Lights in the Sky', 'Lights_in_the_Sky', 209633],
    ['08', 'Corona Radiata', 'Corona_Radiata', 453695],
    ['09', 'The Four of Us are Dying', 'The_Four_of_Us_are_Dying', 277629],
    ['10', 'Demon Seed', 'Demon_Seed', 299494],
] as const;

const catalogue = tracks.map(([number, title, slug, durationMs]) => ({
    id: slug.toLowerCase().replaceAll('_', '-') + '-the-slip',
    title,
    artist,
    durationMs,
    album,
    file: `storage-freemusicarchive-org/music/Creative_Commons/Nine_Inch_Nails/The_Slip/Nine_Inch_Nails_-_${number}_-_${slug}.mp3`,
    attribution: {
        creator: artist,
        source: `https://freemusicarchive.org/music/Nine_Inch_Nails/The_Slip/${slug}/`,
        license: 'CC BY-NC-SA 3.0 US',
        licenseUrl: 'https://creativecommons.org/licenses/by-nc-sa/3.0/us/',
    },
}));

export function guestPreviewEnv(request: Request, env: GuestAudioEnv): GuestAudioEnv {
    const url = new URL(request.url);
    if (!allowedOrigins.has(url.origin) ||
        (url.pathname !== '/api/guest' && !url.pathname.startsWith('/api/guest/')) ||
        env.FOLIA_GUEST_AUDIO_ORIGIN !== undefined || env.FOLIA_GUEST_AUDIO_CATALOG !== undefined) return env;
    return { ...env, FOLIA_GUEST_AUDIO_ORIGIN: 'https://files.freemusicarchive.org', FOLIA_GUEST_AUDIO_CATALOG: JSON.stringify(catalogue) };
}
