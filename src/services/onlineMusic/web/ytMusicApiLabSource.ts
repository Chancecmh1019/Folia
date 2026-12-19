import { createYtMusicApiTransport, YTMUSIC_API_SOURCE_ID, ytMusicApiBase, ytMusicApiIsReady } from './ytMusicApiTransport';
import { registerFoliumWebSource } from './foliumWebSource';

const QA_ORIGIN = 'https://folia-native-audio-qa.folia-one.pages.dev';
const PR123_ORIGIN = 'https://engineering-ytmusic-api-isol.folia-one.pages.dev';
// This is the separately deployed, original-audio QA Worker, not a YouTube audio endpoint.
const DEPLOYED_QA_WORKER = 'https://folia-resolver-lab.chancecmh1019.workers.dev';
type LabConfig = { ytMusicApiLab?: boolean; ytMusicApiBase?: string };

/** Explicitly gated lab source: never enabled on Production or without operator-provided backend. */
export async function registerYtMusicApiLabSource(): Promise<boolean> {
    if (typeof window === 'undefined' || ![QA_ORIGIN, PR123_ORIGIN].includes(window.location.origin)) return false;
    const config = window.__FOLIA_RUNTIME_CONFIG__ as (typeof window.__FOLIA_RUNTIME_CONFIG__ & LabConfig) | undefined;
    const isPr123Preview = window.location.origin === PR123_ORIGIN;
    const buildOptIn = import.meta.env.VITE_FOLIA_YTMUSIC_API_LAB === 'true';
    // On this single isolated PR preview only, connect to the owner's deployed QA Worker.
    // Other sites remain explicit opt-in; an operator can still disable this preview with false.
    const enabled = config?.ytMusicApiLab === true ||
        (config?.ytMusicApiLab !== false && (buildOptIn || isPr123Preview));
    if (!enabled) return false;
    const configured = config?.ytMusicApiBase ?? import.meta.env.VITE_FOLIA_YTMUSIC_API_BASE;
    const base = ytMusicApiBase(configured || (isPr123Preview ? DEPLOYED_QA_WORKER : undefined));
    if (!base || !await ytMusicApiIsReady(base, window.fetch.bind(window))) return false;
    const name = base === DEPLOYED_QA_WORKER ? 'Folia Resolver Lab · 原創測試音訊' : 'YT-Music-API · 測試';
    try {
        registerFoliumWebSource({
            package: { manifest: {
                id: YTMUSIC_API_SOURCE_ID, name, version: '0.1.0',
                sources: [{ id: YTMUSIC_API_SOURCE_ID, name, requires: ['search@1', 'songs@1', 'playback.audio@1'] }],
            }, locales: {} },
            create: () => createYtMusicApiTransport(base, window.fetch.bind(window), name),
        });
        return true;
    } catch (error) {
        console.error('[Folia YT-Music-API lab] Registration failed', error);
        return false;
    }
}
