const fs = require('fs');
const path = require('path');

// electron/stageConnectionFile.cjs
// Stage API 的連線檔案：Stage API 開著時把地址和 bearer token 寫進一個只有本使用者能讀的檔案，
// 本機的外部程式（播放器外掛、橋接指令碼）讀它就能連上，不用讓使用者去設定裡複製 token。
// token 照舊要帶：它擋的是瀏覽器裡的網頁（Stage API 回 CORS *），本機同一使用者的程式本來就讀得到 Folia 的配置。
// Linux 放 $XDG_RUNTIME_DIR/folia/stage.json（tmpfs，登出即清）；別的系統和沒有 XDG_RUNTIME_DIR 時放 userData/stage/connection.json。

const CONNECTION_FILE_VERSION = 1;

/** 連線檔案的位置。 */
function resolveStageConnectionFilePath({ platform = process.platform, env = process.env, userDataDir }) {
  const runtimeDir = env.XDG_RUNTIME_DIR;
  if (platform === 'linux' && typeof runtimeDir === 'string' && path.isAbsolute(runtimeDir)) {
    return path.join(runtimeDir, 'folia', 'stage.json');
  }
  return path.join(userDataDir, 'stage', 'connection.json');
}

/** 寫、刪連線檔案：寫的時候先寫臨時檔案再改名，刪的時候只刪自己這個程序寫的那份。 */
function createStageConnectionFile({ filePath, pid = process.pid, log = () => {} }) {
  let written = false;

  const write = ({ port, token }) => {
    if (!filePath || !Number.isInteger(port) || typeof token !== 'string' || !token) return false;
    const body = JSON.stringify({
      version: CONNECTION_FILE_VERSION,
      pid,
      port,
      baseUrl: `http://127.0.0.1:${port}`,
      token,
    }, null, 2);
    const temporary = `${filePath}.${pid}.tmp`;
    try {
      fs.mkdirSync(path.dirname(filePath), { recursive: true, mode: 0o700 });
      fs.writeFileSync(temporary, body, { mode: 0o600 });
      fs.renameSync(temporary, filePath);
      written = true;
      log('info', 'Wrote the Stage connection file.', { filePath, port });
      return true;
    } catch (error) {
      try { fs.rmSync(temporary, { force: true }); } catch { /* already gone */ }
      log('warn', 'Failed to write the Stage connection file.', error);
      return false;
    }
  };

  const remove = () => {
    if (!filePath || !written) return false;
    written = false;
    try {
      // 另一個 Folia 程序可能已經寫了自己的那份：只刪 pid 是自己的
      const current = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
      if (current?.pid !== pid) return false;
      fs.rmSync(filePath, { force: true });
      log('info', 'Removed the Stage connection file.', { filePath });
      return true;
    } catch (error) {
      if (error?.code !== 'ENOENT') log('warn', 'Failed to remove the Stage connection file.', error);
      return false;
    }
  };

  return { filePath, write, remove };
}

module.exports = {
  CONNECTION_FILE_VERSION,
  createStageConnectionFile,
  resolveStageConnectionFilePath,
};
