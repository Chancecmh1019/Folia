import type { LocalMetadataFields } from '../components/modal/local-metadata/LocalMetadataDraft';

type Row = Record<string, unknown>;
const object = (value: unknown): Row => value && typeof value === 'object' && !Array.isArray(value) ? value as Row : {};
const list = (value: unknown): Row[] => Array.isArray(value) ? value.map(object) : [];
const string = (value: unknown): string => typeof value === 'string' ? value.trim() : '';
const uuid = (value: unknown): string => /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(string(value)) ? string(value) : '';
const count = (value: unknown): string => /^[1-9][0-9]{0,3}$/.test(String(value ?? '')) ? String(value) : '';
const credits = (value: unknown): string[] => list(value).map(row => string(row.name) || string(object(row.artist).name)).filter(Boolean);

export interface MusicBrainzDraftCandidate {
    key: string;
    recordingId: string;
    releaseId?: string;
    releaseGroupId?: string;
    durationMs?: number;
    date?: string;
    edition?: string;
    fields: Partial<LocalMetadataFields>;
}

export function parseMusicBrainzRecordings(raw: unknown): MusicBrainzDraftCandidate[] {
    const candidates: MusicBrainzDraftCandidate[] = [];
    const seen = new Set<string>();
    for (const recording of list(object(raw).recordings).slice(0, 12)) {
        const recordingId = uuid(recording.id);
        const title = string(recording.title);
        if (!recordingId || !title) continue;
        const artists = credits(recording['artist-credit']);
        const durationMs = typeof recording.length === 'number' && Number.isFinite(recording.length) && recording.length > 0
            ? recording.length : undefined;
        const releases = list(recording.releases).filter(row => uuid(row.id) && string(row.title)).slice(0, 4);
        for (const release of releases.length ? releases : [{}]) {
            const releaseId = uuid(release.id);
            const releaseGroup = object(release['release-group']);
            const releaseGroupId = uuid(releaseGroup.id);
            const album = string(release.title);
            const key = `${recordingId}:${releaseId}`;
            if (seen.has(key)) continue;
            seen.add(key);
            candidates.push({
                key, recordingId, releaseId: releaseId || undefined, releaseGroupId: releaseGroupId || undefined, durationMs,
                date: string(release.date) || undefined,
                edition: [string(release.disambiguation), string(releaseGroup['primary-type']), string(release.country)].filter(Boolean).join(' · ') || undefined,
                fields: { title, ...(artists.length ? { artist: artists.join('\n') } : {}), ...(album ? { album } : {}) },
            });
        }
    }
    return candidates;
}

export function attachMusicBrainzReleasePositions(candidate: MusicBrainzDraftCandidate, raw: unknown): MusicBrainzDraftCandidate {
    const release = object(raw);
    if (!candidate.releaseId || uuid(release.id) !== candidate.releaseId) return candidate;
    const matches = list(release.media).flatMap(disc => list(disc.tracks).flatMap(track =>
        uuid(object(track.recording).id) === candidate.recordingId ? [{ track: count(track.position), disc: count(disc.position) }] : []));
    // The same recording can appear more than once on a release. Do not guess.
    if (matches.length !== 1) return candidate;
    const { disc, track } = matches[0];
    return { ...candidate, fields: { ...candidate.fields, ...(disc ? { disc } : {}), ...(track ? { track } : {}) } };
}

type MusicBrainzInput = Parameters<NonNullable<NonNullable<Window['electron']>['musicBrainzMetadata']>>[1];
async function request(input: MusicBrainzInput, signal: AbortSignal): Promise<unknown> {
    signal.throwIfAborted();
    const bridge = window.electron;
    if (!bridge?.musicBrainzMetadata) throw new Error('MusicBrainz metadata search requires Folia Desktop');
    const id = crypto.randomUUID();
    const cancel = () => { void bridge.cancelMusicBrainzMetadata?.(id).catch(() => {}); };
    signal.addEventListener('abort', cancel, { once: true });
    try {
        const value = await bridge.musicBrainzMetadata(id, input);
        signal.throwIfAborted();
        return value;
    } finally {
        signal.removeEventListener('abort', cancel);
    }
}

export const musicBrainzMetadataAvailable = (): boolean => typeof window !== 'undefined' && Boolean(window.electron?.musicBrainzMetadata);

export async function searchMusicBrainzMetadata(query: string, signal: AbortSignal): Promise<MusicBrainzDraftCandidate[]> {
    return parseMusicBrainzRecordings(await request({ operation: 'recording-search', query }, signal));
}

export async function loadMusicBrainzEdition(candidate: MusicBrainzDraftCandidate, signal: AbortSignal): Promise<MusicBrainzDraftCandidate> {
    if (!candidate.releaseId) return candidate;
    return attachMusicBrainzReleasePositions(candidate, await request({ operation: 'release', id: candidate.releaseId }, signal));
}

export async function loadCoverArtArchivePreview(id: string, signal: AbortSignal): Promise<string | null> {
    const raw = await request({ operation: 'front-thumbnail', id }, signal);
    if (raw === null) return null;
    const { mime, base64 } = object(raw);
    if ((mime !== 'image/jpeg' && mime !== 'image/png') || typeof base64 !== 'string'
        || base64.length > 1_398_104 || !/^[a-z0-9+/]+={0,2}$/i.test(base64)) throw new Error('Invalid cover thumbnail');
    return `data:${mime};base64,${base64}`;
}

export type CoverArtArchiveSelection = { releaseId: string; url: string };

export function decodeCoverArtArchiveThumbnail({ releaseId, url }: CoverArtArchiveSelection): Blob {
    if (!uuid(releaseId) || url.length > 1_398_130) throw new Error('Invalid cover selection');
    const match = /^data:(image\/(?:jpeg|png));base64,([a-z0-9+/]+={0,2})$/i.exec(url);
    if (!match) throw new Error('Invalid cover selection');
    const bytes = Uint8Array.from(atob(match[2]), char => char.charCodeAt(0));
    const mime = match[1].toLowerCase();
    const magic = mime === 'image/png' ? [137, 80, 78, 71, 13, 10, 26, 10] : [255, 216, 255];
    if (bytes.length > 1_048_576 || !magic.every((value, index) => value === bytes[index])) throw new Error('Invalid cover selection');
    return new Blob([bytes], { type: mime });
}
