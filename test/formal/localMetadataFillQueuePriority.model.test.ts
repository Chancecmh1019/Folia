import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { explore } from './explorer';
import { fillQueueModel, WITH_PRIORITY } from './localMetadataFillQueueModel';

// test/formal/localMetadataFillQueuePriority.model.test.ts
// 本地歌後設資料後臺補缺的佇列（src/services/localMetadataFillQueue.ts）的模型，插隊的那一遍。模型本身和要保證的性質在
// localMetadataFillQueueModel.ts；不插隊的那一遍在 localMetadataFillQueue.model.test.ts，兩個檔案由 vitest 並行跑。

describe('formal: local metadata fill queue, songs put at the front', () => {
    beforeAll(() => {
        vi.spyOn(console, 'warn').mockImplementation(() => {});
    });
    afterAll(() => {
        vi.restoreAllMocks();
    });

    // 耗時見 dev/dedicatus/formalModels.mjs；CI 上留足餘量。
    it('puts prioritized songs first without starving them, and keeps the rest of the rules', async () => {
        const result = await explore(fillQueueModel(WITH_PRIORITY));
        console.info(`[formal] ${result.states} states, ${result.transitions} transitions`);
        expect(result.exhausted).toBe(true);
    }, 1_200_000);
});
