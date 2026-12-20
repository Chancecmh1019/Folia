import { Buffer } from 'buffer';

// worker/bufferGlobal.ts
// 打進 Worker 的音樂平臺後端在請求裡用 Buffer；Workers 不開 nodejs_compat 就沒有這個全域性。
// worker/index.ts 第一行 import 這個檔案，所以它先於其餘模組、fetch handler 和匯出的 Durable Object 具現化執行 ——
// MQTT codec 也用 Buffer，DO 和入口在同一個 bundle、同一個 isolate 裡。
(globalThis as typeof globalThis & { Buffer: typeof Buffer }).Buffer = Buffer;
