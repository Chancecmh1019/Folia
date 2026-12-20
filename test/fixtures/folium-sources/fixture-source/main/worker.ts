import { parentPort } from 'node:worker_threads';
import { catalog } from 'fixture-asar-dep';
import { label } from 'fixture-bundle-dep';
import type { WorkerAnswer, WorkerQuestion } from './protocol';
// test/fixtures/folium-sources/fixture-source/main/worker.ts
// 建置夾具音源的 worker（worker.cjs）：線上程裡從 deps 歸檔取依賴（createRequire），答一段文字。

parentPort?.on('message', (question: WorkerQuestion) => {
    const answer: WorkerAnswer = { id: question.id, from: `worker:${label(question.query)}:${catalog().length}` };
    parentPort?.postMessage(answer);
});
