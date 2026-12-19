import { createYtMusicApiTransport, YTMUSIC_API_SOURCE_ID, ytMusicApiBase, ytMusicApiIsReady } from './ytMusicApiTransport';
import { registerFoliumWebSource } from './foliumWebSource';

const QA_ORIGIN = 'https://folia-native-audio-qa.folia-one.pages.dev';
const PR123_ORIGIN = 'https://engineering-ytmusic-api-isol.folia-one.pages.dev';
// Owner-verified HTTPS API for this single isolated QA preview; never a Production default.
const PR123_RENDER_API = 'https://folia-ytmusic-node-qa.onrender.com';
type LabConfig = { ytMusicApiLab?: boolean; ytMusicApiBase?: string };

/** Explicitly gated lab source: never enabled on Production or without operator-provided backend. */
export async function registerYtMusicApiLabSource(): Promise<boolean> {
    if (typeof window === 'undefined' || ![QA_ORIGIN, PR123_ORIGIN].includes(window.location.origin)) return false;
    const config = window.__FOLIA_RUNTIME_CONFIG__ as (typeof window.__FOLIA_RUNTIME_CONFIG__ & LabConfig) | undefined;
    const isPr123Preview = window.location.origin === PR123_ORIGIN;
    const buildOptIn = import.meta.env.VITE_FOLIA_YTMUSIC_API_LAB === 'true';
    // The owner-verified Render API is a preview-only fallback; explicit runtime false wins.
    if (config?.ytMusicApiLab === false ||
        (config?.ytMusicApiLab !== true && !buildOptIn && !isPr123Preview)) return false;
    const base = ytMusicApiBase(config?.ytMusicApiBase ??
        import.meta.env.VITE_FOLIA_YTMUSIC_API_BASE ?? (isPr123Preview ? PR123_RENDER_API : undefined));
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
