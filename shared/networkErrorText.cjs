"use strict";

// shared/networkErrorText.cjs
// 網路錯誤文字的識別，Electron 主程序用；渲染程序用 shared/networkErrorText.mjs，兩份內容須保持一致
// （test/unit/shared/networkErrorText.test.ts 對照兩份的輸出）。
// 網易上游 request 把 axios 的網路錯誤 reject 成 { status: 502, body: { code: 502, msg: err.message } }，丟了 err.code，
// 只能按 Node 的錯誤文字認。

// Node 裡 code 為 ECONNRESET 的幾種 message：讀時被重置、對端直接結束通話、TLS 握手前被斷開。
const CONNECTION_RESET_PATTERN = /ECONNRESET|socket hang up|socket disconnected before secure TLS connection/i;

// 請求沒拿到任何 HTTP 響應的幾類網路層失敗：被重置、超時、拒絕連線、DNS 失敗、路由不可達、寫到已關閉的連線。
const NETWORK_FAILURE_PATTERN = /ECONNRESET|socket hang up|socket disconnected before secure TLS connection|ETIMEDOUT|ESOCKETTIMEDOUT|ECONNREFUSED|ECONNABORTED|ENOTFOUND|EAI_AGAIN|ENETUNREACH|EHOSTUNREACH|EPIPE|timeout of \d+ms exceeded/i;

/** 錯誤文字是否表示連線被對端重置。 */
const isConnectionResetMessage = (text) => CONNECTION_RESET_PATTERN.test(String(text ?? ''));

/** 錯誤文字是否表示網路層失敗（沒有拿到 HTTP 響應）；這類失敗換個時刻重發往往就能成功。 */
const isNetworkFailureMessage = (text) => NETWORK_FAILURE_PATTERN.test(String(text ?? ''));

module.exports = {
  isConnectionResetMessage,
  isNetworkFailureMessage,
};
