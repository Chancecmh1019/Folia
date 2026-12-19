import { createYtMusicApiTransport, YTMUSIC_API_SOURCE_ID, ytMusicApiBase, ytMusicApiIsReady } from './ytMusicApiTransport';
import { registerFoliumWebSource } from './foliumWebSource';

const QA_ORIGIN = 'https://folia-native-audio-qa.folia-one.pages.dev';
const PR123_ORIGIN = 'https://engineering-ytmusic-api-isol.folia-one.pages.dev';
type LabConfig = { ytMusicApiLab?: boolean; ytMusicApiBase?: string };

/** Explicitly gated lab source: never enabled on Production or without operator-provided backend. */
export async function registerYtMusicApiLabSource(): Promise<boolean> {
    if (typeof window === 'undefined' || ![QA_ORIGIN, PR123_ORIGIN].includes(window.location.origin)) return false;
    const config = window.__FOLIA_RUNTIME_CONFIG__ as (typeof window.__FOLIA_RUNTIME_CONFIG__ & LabConfig) | undefined;
    const buildOptIn = import.meta.env.VITE_FOLIA_YTMUSIC_API_LAB === 'true';
    // An unverified workers.dev hostname must never become an implicit playback source.
    // The operator must supply a deployed, working and authorized backend explicitly.
    if (config?.ytMusicApiLab === false || (config?.ytMusicApiLab !== true && !buildOptIn)) return false;
    const base = ytMusicApiBase(config?.ytMusicApiBase ?? import.meta.env.VITE_FOLIA_YTMUSIC_API_BASE);
    if (!base || !await ytMusicApiIsReady(base, window.fetch.bind(window))) return false;
    const name = 'YT-Music-API · 測試';
    try {
        registerFoliumWebSource({
            package: { manifest: {
                id: YTMUSIC_API_SOURCE_ID, name, version: '0.1.0',
                sources: [{ id: YTMUSIC_API_SOURCE_ID, name, requires: ['search@1', 'songs@1', 'playback.audio@1'] }],
            }, locales: {} },
            create: () => createYtMusicApiTransport(base, window.fetch.bind(window)),
        });
        return true;
    } catch (error) {
        console.error('[Folia YT-Music-API lab] Registration failed', error);
        return false;
    }
}
