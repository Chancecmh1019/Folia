import fs from 'node:fs';

// packages/coven/test/aeolian/fixtures/hangAgent.mjs
// 一直不回話、也不退出的代理：把自己的 pid 寫進第一個引數指的檔案，測試據此確認超時後它被一起殺掉了。
if (process.argv[2]) fs.writeFileSync(process.argv[2], String(process.pid));
setInterval(() => {}, 1000);
