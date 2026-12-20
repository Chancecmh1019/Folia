import fs from 'node:fs';

// 當前檔案：限制 Docker 音樂 API 將瀏覽器或容器私網地址偽裝成音樂平臺請求來源。
const provider = process.argv[2];
const patches = {
  kugou: {
    file: 'node_modules/kugoumusicapi/server.js',
    before: '          let ip = req.ip;\n',
    after: "          let ip = process.env.FOLIA_FORWARD_CLIENT_IP === 'true' ? req.ip : '';\n",
  },
};

const patch = patches[provider];
if (!patch) {
  throw new Error(`Unsupported music API provider: ${provider || '(missing)'}`);
}

const source = fs.readFileSync(patch.file, 'utf8');
const matchCount = source.split(patch.before).length - 1;
if (matchCount !== 1) {
  throw new Error(`Expected one client IP patch target in ${patch.file}, found ${matchCount}`);
}

fs.writeFileSync(patch.file, source.replace(patch.before, patch.after));
console.log(`Disabled implicit client IP forwarding for ${provider}`);
