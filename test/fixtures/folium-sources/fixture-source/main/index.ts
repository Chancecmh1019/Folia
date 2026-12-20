import path from 'node:path';
import { Worker } from 'node:worker_threads';
import type { FoliumSourceMainApi } from '@folia/folium';
import { errorFields } from '@folia/folium-source-kit';
import { depsRequire } from '@folia/source-deps';
import { catalog, loadedFrom } from 'fixture-asar-dep';
import { label } from 'fixture-bundle-dep';
import esmDefault, { greet } from 'fixture-esm-only';
import type { WorkerAnswer, WorkerQuestion } from './protocol';
// test/fixtures/folium-sources/fixture-source/main/index.ts
// 建置夾具音源的 main 入口：搜尋的答案由四條建置路徑各出一段——打進 bundle 的包（label）、deps 歸檔裡的包
// （catalog，它掃自己的 module/ 目錄）、worker 執行緒（worker.cjs，它也從歸檔取依賴）、vendor.mjs 裡的 ESM-only 包。
// 桌面實測從搜尋結果就能看出每條路徑都通了；`probe` 交回歸檔的實際位置，和經 `@folia/source-deps` 按路徑找到的一個包內檔案。

/** main 入口。 */
export default function activate(api: FoliumSourceMainApi): void {
    const worker = new Worker(path.join(__dirname, 'worker.cjs'));
    const waiting = new Map<number, (answer: WorkerAnswer) => void>();
    let next = 0;
    worker.on('message', (answer: WorkerAnswer) => {
        waiting.get(answer.id)?.(answer);
        waiting.delete(answer.id);
    });
    worker.on('error', (error) => { api.log.warn('worker failed', errorFields(error)); });
    const ask = (query: string) => new Promise<WorkerAnswer>((resolve) => {
        next += 1;
        waiting.set(next, resolve);
        const question: WorkerQuestion = { id: next, query };
        worker.postMessage(question);
    });
    api.onDispose(() => { void worker.terminate(); });

    const rows = async (query: string) => {
        const answer = await ask(query);
        const parts = [label(query), ...catalog(), answer.from, greet(esmDefault.kind)];
        return parts.map((part, index) => ({ id: `${query}-${index}`, title: `${query} · ${part}`, artist: 'probe' }));
    };
    api.rpc.handle('search', (query: unknown) => rows(typeof query === 'string' ? query : ''));
    api.rpc.handle('song', async (id: unknown) => {
        const [query, index] = typeof id === 'string' ? id.split('-') : [];
        return (await rows(query ?? '')).find((row) => row.id === `${query}-${index}`) ?? null;
    });
    api.rpc.handle('probe', () => ({ depsFrom: loadedFrom, catalog: catalog(), resolved: depsRequire.resolve('fixture-asar-dep/module/alpha.cjs') }));
    api.log.info(`main ready, deps from ${loadedFrom}`);
}
