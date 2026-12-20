'use strict';

// electron/ipcAccessGuard.cjs
// 給「只該由第一方視窗呼叫」的 IPC handler 包一層來源校驗。抽成工廠的原因有兩個：
// 一是能在不啟動 Electron 的前提下斷言「不可信來源確實沒被執行」（main.cjs 載入即建視窗）；
// 二是讓每條通道各自宣告拒絕時的行為（讀介面回受限值、寫介面直接拒），避免一處誤配影響全部。
//
// **保護邊界（評審要求寫明）**：這裡比的是 `event.sender` 對應的 webContents 是不是已知的第一方視窗。
// 它能拒絕其它視窗——包括 window.open 出來的、帶著同一個 preload 的那些；它**擋不住主窗口裡
// 已經注入的指令碼**（那種情況下 sender 就是主視窗本身）。頁面 URL / senderFrame / CSP 是另一層的事，
// 不在這個校驗的職責內。所以它是一個收窄呼叫面的防禦性措施，不是「已確認漏洞」的封堵。
const createSenderGuardedHandler = ({ isTrusted, handler, onUntrusted, channel }) => (event, ...args) => {
  if (!isTrusted(event)) {
    if (typeof onUntrusted === 'function') {
      return onUntrusted(event);
    }
    // 預設：寫通道直接拒，先把「不該來的人不許執行」這件事做對。
    throw new Error(`Untrusted renderer attempted to call the ${channel} channel.`);
  }
  return handler(event, ...args);
};

module.exports = { createSenderGuardedHandler };
