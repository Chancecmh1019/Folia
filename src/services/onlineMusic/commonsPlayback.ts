import type { SongResult } from '../../types';
import { getPlaybackSourceRef } from '../../utils/appPlaybackGuards';
import { approvedCommonsRecording } from './web/commonsRecordings';

export function getCommonsRecording(track: SongResult) {
    const ref = getPlaybackSourceRef(track);
    return ref.kind === 'online' && ref.providerId === 'wikimedia-commons'
        ? approvedCommonsRecording(ref.mediaId) : null;
}
