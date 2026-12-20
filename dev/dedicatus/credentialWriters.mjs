// dev/dedicatus/credentialWriters.mjs
// D604 的登記表：賬號憑據（代表“誰登入著”的 token、userid、cookie）只能在這裡登記過的函數里寫，
// 每個函式還限定它能寫哪幾個鍵。規則在 dev/dedicatus/eslint/plugin.mjs 的 credential-write-sites。
//
// 為什麼要登記：#1104 的會話被“公開歌單建立者的 userid”蓋掉，就是因為處理每一個響應的函式都能寫賬號欄位。
// 登記表讓“誰能改登入賬號”變成幾個小而專一的入口；新加一處寫入要改這張表，審查時一眼能看到。
// 登記的函式要滿足其一，並在說明裡寫清楚是哪一種：只在確認的登入（或同一會話的續期）之後被呼叫；
// 或者函式自己擋掉賬號項，只寫別的。
//
// 檢查範圍：渲染程序經 providerStorage 寫的會話值，音源模組 client 經 folium.sources.pageStore(id).set(鍵, 值) 寫的會話值
// （同一個鍵，S5 補的），和酷狗橋接層的會話 cookie 物件（含整個重新賦值）。
// 其他平臺主程序裡的會話儲存庫（QQ 包內部，以及遷成模組的 sources/<id>/main/ 裡的：波點、飛牛、YouTube Music、Spotify）還沒納入：
// main 入口的 api.legacy.store.set(鍵, 值) 存的是整份加密的會話，鍵名（BODIAN_SESSION_V2 這類）不是這裡按名字認的憑據鍵。
//
// Folium 2.0：平臺逐家搬進 sources/<id>/（S5）。規則也查 sources/**（eslint.config.mjs 的 APP_CODE），表裡的鍵是檔案路徑，
// 檔案搬走時這裡跟著改成新路徑（沒改的話那幾處寫入會被報出來，不會漏查）。

/** 算作賬號憑據的鍵。裝置 id（dfid）、匿名會話（anonymous_cookie）不算。 */
export const CREDENTIAL_KEYS = ['token', 'userid', 'user_id', 'cookie'];

/** 寫憑據的函式：`writeProviderSessionValue(平臺, 鍵, 值)`（改名匯入也認）。 */
export const CREDENTIAL_WRITE_CALLS = ['writeProviderSessionValue'];
/** 直接寫 localStorage 時拼會話鍵的函式：`localStorage.setItem(getProviderSessionKey(平臺, 鍵), 值)` 也算寫憑據。 */
export const CREDENTIAL_STORAGE_KEY_CALLS = ['getProviderSessionKey'];
/** 返回音源模組同步頁面儲存的呼叫：`folium.sources.pageStore(id).set(鍵, 值)`（存進變數再 set 也認）落在和 providerStorage 同一個鍵上。 */
export const CREDENTIAL_PAGE_STORE_CALLS = ['pageStore'];
/**
 * 檔案 → 會話 cookie 物件的名字，以及返回它的函式（`const jar = ensureCookies()` 這樣的別名也認）。
 * 只在登記的檔案裡認：別處叫 cookies 的變數和登入會話無關。
 */
export const CREDENTIAL_OBJECTS = { 'sources/kugou/main/kugouApiBridge.cjs': ['sessionCookies', 'cookies'] };
export const CREDENTIAL_OBJECT_FACTORIES = { 'sources/kugou/main/kugouApiBridge.cjs': ['ensureCookies'] };

/**
 * 檔案 → 函式 → 允許寫的鍵。`*` 只放行執行時才知道的鍵（`obj[key] = …`），登記了它的函式要自己擋掉賬號項。
 * @type {Record<string, Record<string, string[]>>}
 */
export const CREDENTIAL_WRITERS = {
    'src/services/onlineMusic/providerStorage.ts': {
        // 會話值的存取原語本身：鍵由呼叫方給，呼叫方受這張表約束
        writeProviderSessionValue: ['*'],
    },
    'sources/kugou/core/kugouTransport.ts': {
        // 確認的掃碼登入（status 4）帶來的 cookie 和賬號，token 與 userid 整對寫入
        rememberConfirmedSignIn: ['token', 'userid', 'cookie'],
        // 其他響應帶回的 cookie：函式自己去掉賬號項
        rememberSessionCookies: ['cookie'],
        // 桌面版的賬號提示：只從確認的登入和 user_detail（橋接層填的是會話自己的賬號）呼叫
        rememberSignedInAccountId: ['userid'],
        // 清掉裝置 id，其餘 cookie 原樣寫回
        clearWebDeviceIdentity: ['cookie'],
        // 下面三個只寫 null（頁面儲存沒有單獨的刪除，set(key, null) 就是刪）：
        // 桌面版清掉舊版本寫進視窗儲存的憑據（憑據只在主程序的橋裡）
        dropRendererCredentials: ['cookie', 'token'],
        // 桌面版退出時去掉賬號 id 提示
        forgetSignedInAccountId: ['userid'],
        // 網頁版的會話整個去掉：退出，或酷狗不再認的登入
        forgetWebSession: ['cookie', 'token', 'userid'],
    },
    'sources/qq/core/qqTransport.ts': {
        // 只在 login_qr_check 確認（code 803）時寫
        persistConfirmedSession: ['cookie'],
        // 只寫 null：退出登入，或後端不再認的會話
        clearQqSession: ['cookie'],
    },
    'sources/qq/core/qqProvider.ts': {
        // 掃碼輪詢確認（803）的分支
        checkLogin: ['cookie'],
    },
    'sources/qq/core/qqSessionRefresh.ts': {
        // 同一個會話的續期：輪換出的新 token，換賬號或退出後不寫
        refreshOnce: ['cookie'],
    },
    'sources/kugou/main/kugouApiBridge.cjs': {
        // 確認的掃碼登入（login_qr_check、status 4），整對寫入
        adoptConfirmedSignIn: ['token', 'userid'],
        // 同一會話的續期（login_token，取 VIP 憑據）：賬號 id 和發出時的 token 都沒變才呼叫
        adoptRenewedSession: ['token'],
        // 響應帶回的裝置 cookie：函式自己擋掉賬號 cookie
        rememberDeviceCookie: ['*'],
        // 第一次用時載入存著的會話（或者一套新的裝置 cookie）
        ensureCookies: ['*'],
        // 退出登入：整個換成去掉了賬號和裝置憑據的 cookie
        dropAccountCookies: ['*'],
    },
};
