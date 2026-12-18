import type { GuestAudioEnv } from './guestAudio';

/** Only public, independently verified noncommercial QA audio. No proxy, credentials, or audio files in Git. */
export const LICENSED_PREVIEW_ORIGIN = 'https://folia-native-audio-qa.folia-one.pages.dev';
const track = {
    id: 'discipline-the-slip',
    title: 'Discipline',
    artist: 'Nine Inch Nails',
    durationMs: 259187,
    album: 'The Slip',
    file: 'storage-freemusicarchive-org/music/Creative_Commons/Nine_Inch_Nails/The_Slip/Nine_Inch_Nails_-_04_-_Discipline.mp3',
    attribution: {
        creator: 'Nine Inch Nails',
        source: 'https://freemusicarchive.org/index.php/music/Nine_Inch_Nails/The_Slip/Discipline/',
        license: 'CC BY-NC-SA 3.0 US',
        licenseUrl: 'https://creativecommons.org/licenses/by-nc-sa/3.0/us/',
    },
} as const;

export function guestPreviewEnv(request: Request, env: GuestAudioEnv): GuestAudioEnv {
    const url = new URL(request.url);
    if (url.origin !== LICENSED_PREVIEW_ORIGIN ||
        (url.pathname !== '/api/guest' && !url.pathname.startsWith('/api/guest/')) ||
        env.FOLIA_GUEST_AUDIO_ORIGIN !== undefined || env.FOLIA_GUEST_AUDIO_CATALOG !== undefined) return env;
    return { ...env, FOLIA_GUEST_AUDIO_ORIGIN: 'https://files.freemusicarchive.org', FOLIA_GUEST_AUDIO_CATALOG: JSON.stringify([track]) };
}
