import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { explore } from './explorer';
import { fillQueueModel, PLAIN } from './localMetadataFillQueueModel';

// test/formal/localMetadataFillQueue.model.test.ts
// 本地歌後設資料後臺補缺的佇列（src/services/localMetadataFillQueue.ts）的模型，不插隊的那一遍。模型本身和要保證的性質在
// localMetadataFillQueueModel.ts；插隊的那一遍在 localMetadataFillQueuePriority.model.test.ts，兩個檔案由 vitest 並行跑。

describe('formal: local metadata fill queue', () => {
    beforeAll(() => {
        vi.spyOn(console, 'warn').mockImplementation(() => {});
    });
    afterAll(() => {
        vi.restoreAllMocks();
    });

    // 耗時見 dev/dedicatus/formalModels.mjs；CI 上留足餘量。
    it('runs each song once at a time, stops on cancel or disable, retries failures a bounded number of times, pauses on a run of failures, and settles', async () => {
        const result = await explore(fillQueueModel(PLAIN));
        console.info(`[formal] ${result.states} states, ${result.transitions} transitions`);
        expect(result.exhausted).toBe(true);
    }, 1_200_000);
});
