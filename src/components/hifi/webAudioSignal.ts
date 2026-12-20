import type { PlaybackRepresentation } from '../../types/playbackRecovery';

// Web 播放通路只報告當前源實際使用的轉碼副本，不把預熱或以前播放留下的記錄算進來。

export const webAudioSignal = (source: string | null, representation: PlaybackRepresentation | null) => {
    const active = Boolean(source);
    const matching = active && representation?.url === source ? representation : null;
    const transcoded = active && (matching?.kind === 'transcoded' || source?.startsWith('folia-transcode:') === true);
    return {
        active,
        transcode: !active ? 'noSource' : transcoded ? 'transcoded' : 'notTranscoded',
        mimeType: matching?.mimeType || null,
    } as const;
};
