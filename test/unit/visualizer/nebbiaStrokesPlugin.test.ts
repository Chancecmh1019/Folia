import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { bundleFiles, buildStrokeData, CHANGE_NOTICE, nebbiaStrokesPlugin, readCache } from '../../../dev/nebbia/nebbiaStrokesPlugin.mjs';

// test/unit/visualizer/nebbiaStrokesPlugin.test.ts
// 建置時從 AnimCJK graphics 資料抽筆畫中線：y 翻成向下、丟掉方格外的輔助筆畫、同一個字先出現的檔案優先；
// 產物裡 JSON 自帶修改說明、附 NOTICE 和授權原文（APL 第 2(a) 條）；壞了的快取不拿來用；
// 開發伺服器的中介軟體只接這幾個檔案，別的請求（包括壞的百分號編碼）原樣放過、不觸發下載。

const line = (character: string, medians: [number, number][][]) => JSON.stringify({ character, strokes: ['M0,0'], medians });

describe('buildStrokeData', () => {
    it('keeps only the medians, with y pointing down from the 900 baseline', () => {
        const data = buildStrokeData([line('一', [[[100, 400], [900, 400]]])]);
        expect(data).toEqual({ 一: [[[100, 500], [900, 500]]] });
    });

    it('drops strokes that leave the 1024 grid (kana animation helpers)', () => {
        const data = buildStrokeData([line('あ', [[[100, 400], [200, 400]], [[100, 400], [1100, 400]]])]);
        expect(data['あ']).toEqual([[[100, 500], [200, 500]]]);
    });

    it('lets the first file win when a character appears twice, and skips blank lines', () => {
        const data = buildStrokeData([
            `${line('中', [[[1, 900]]])}\n\n`,
            line('中', [[[2, 900]]]),
        ]);
        expect(data['中']).toEqual([[[1, 0]]]);
    });
});

describe('nebbiaStrokesPlugin dev middleware', () => {
    type Middleware = (req: { url?: string }, res: unknown, next: () => void) => Promise<void> | void;

    const middleware = () => {
        let handler: Middleware | undefined;
        const server = { config: { base: '/', logger: { warn: vi.fn() } }, middlewares: { use: (fn: Middleware) => { handler = fn; } } };
        (nebbiaStrokesPlugin() as unknown as { configureServer: (s: typeof server) => void }).configureServer(server);
        return handler!;
    };

    it('passes unrelated and malformed URLs on without throwing or downloading', async () => {
        const fetchSpy = vi.spyOn(globalThis, 'fetch');
        const handle = middleware();
        for (const url of ['/%', '/%E0%A4%A', '/index.html', '/licenses/other.txt']) {
            const next = vi.fn();
            await handle({ url }, {}, next);
            expect(next).toHaveBeenCalledTimes(1);
        }
        expect(fetchSpy).not.toHaveBeenCalled();
        fetchSpy.mockRestore();
    });
});

describe('bundleFiles', () => {
    it('puts the modification notice into the JSON and ships NOTICE and the license texts beside it', () => {
        const files = bundleFiles({
            strokes: { 一: [[[100, 500], [900, 500]]] },
            licenses: [['COPYING.txt', Buffer.from('copying')], ['ARPHICPL.TXT', Buffer.from('apl')]],
        });
        expect([...files.keys()].sort()).toEqual([
            'licenses/nebbia-strokes/ARPHICPL.TXT',
            'licenses/nebbia-strokes/COPYING.txt',
            'licenses/nebbia-strokes/NOTICE.txt',
            'nebbia-strokes.json',
        ]);
        const json = JSON.parse(files.get('nebbia-strokes.json')!.toString('utf8'));
        expect(json[' notice']).toBe(CHANGE_NOTICE);
        expect(json['一']).toEqual([[[100, 500], [900, 500]]]);
        expect(CHANGE_NOTICE).toMatch(/Modified on \d{4}-\d{2}-\d{2}/);
        expect(files.get('licenses/nebbia-strokes/NOTICE.txt')!.toString('utf8')).toContain(CHANGE_NOTICE);
        expect(files.get('licenses/nebbia-strokes/ARPHICPL.TXT')!.toString('utf8')).toBe('apl');
    });
});

describe('readCache', () => {
    const withCache = async (strokesJson: string, run: (dir: string) => Promise<void>) => {
        const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'nebbia-strokes-cache-'));
        try {
            await fs.writeFile(path.join(dir, 'COPYING.txt'), 'copying');
            await fs.writeFile(path.join(dir, 'ARPHICPL.TXT'), 'apl');
            await fs.writeFile(path.join(dir, 'nebbia-strokes.json'), strokesJson);
            await run(dir);
        } finally {
            await fs.rm(dir, { recursive: true, force: true });
        }
    };

    it('uses a complete cache', () => withCache('{"一":[[[1,2]]]}', async (dir) => {
        expect((await readCache(dir))?.strokes).toEqual({ 一: [[[1, 2]]] });
    }));

    it('rejects a cache whose JSON was cut off half-written', () => withCache('{"一":[[[1,', async (dir) => {
        expect(await readCache(dir)).toBeNull();
    }));

    it('rejects a cache with a license text missing', () => withCache('{}', async (dir) => {
        await fs.rm(path.join(dir, 'ARPHICPL.TXT'));
        expect(await readCache(dir)).toBeNull();
    }));
});
