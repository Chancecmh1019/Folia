'use strict';

// electron/externalUrlPolicy.cjs
// 「開啟外部連結」的校驗與工廠：從 main.cjs 裡抽出來，是為了能在不啟動 Electron 的前提下被測
// （main.cjs 一 require 就會建視窗、起內嵌後端、註冊托盤）。main.cjs 用的是這裡匯出的同一個工廠，
// 所以測試跑的就是產品程式碼本身，不是複製一份的平行實現。
//
// 為什麼要有這層：渲染程序一旦被注入、或某個呼叫面把不可信字串交給這個 IPC，
// `shell.openExternal` 會讓系統按註冊的協議處理程序去開啟它（file:// 開本地資源、
// ms-settings: 開系統設定頁、任何自定義協議取決於機器上裝了什麼）。這不是「任意程式碼執行」本身，
// 能不能造成後果取決於系統與協議處理程序；白名單的意義是把這條觸發面收窄到瀏覽器連結。
const ALLOWED_EXTERNAL_PROTOCOLS = new Set(['http:', 'https:']);

/**
 * 校驗一個外部連結：只接受 http(s)，返回規範化後的 URL；任何其它情況返回 null。
 * 返回 null 的三種情形都按「拒絕」處理：不是非空字串、解析不了、協議不在白名單。
 */
const resolveExternalUrl = (url) => {
  if (typeof url !== 'string' || !url.trim()) {
    return null;
  }

  let parsed;
  try {
    parsed = new URL(url.trim());
  } catch {
    return null;
  }
  if (!ALLOWED_EXTERNAL_PROTOCOLS.has(parsed.protocol)) {
    return null;
  }
  return parsed.toString();
};

/**
 * 造一個 openExternalUrl：`openExternal` 由呼叫方注入（生產環境是 shell.openExternal，
 * 測試裡是個 spy，這樣「非法協議沒有真的去開東西」這件事能被直接斷言）。
 * 返回 true 表示已交給系統，false 表示被拒絕。
 */
const createExternalUrlOpener = ({ openExternal, onBlocked }) => async (url) => {
  const resolved = resolveExternalUrl(url);
  if (resolved === null) {
    if (typeof onBlocked === 'function') {
      onBlocked(url);
    }
    return false;
  }
  await openExternal(resolved);
  return true;
};

module.exports = {
  ALLOWED_EXTERNAL_PROTOCOLS,
  resolveExternalUrl,
  createExternalUrlOpener,
};
