// sources/fnmusic/main/fnmusicApiBridge.cjs
// 飛牛音樂（fnOS 官方音樂伺服器）API 主程序橋。
//
// 為什麼需要主程序橋：
//  1. 渲染程序 fetch 不允許設定 Cookie 請求頭（Chromium 受限頭），而飛牛音樂認證依賴
//     `music-token` cookie（網頁端 credentials:'include' 自動攜帶）。
//  2. 跨域請求受 CORS 限制，NAS 不一定會放行；主程序 Node http/https 無此限制。
//  3. 使用者 NAS 多為自簽名 HTTPS 證書，主程序可直接 rejectUnauthorized:false。
//
// 協議（提取自飛牛音樂網頁 JS bundle，見 docs/fnmusic-protocol.md）：
//  - 基礎路徑 {origin}/music/api/v1{path}
//  - 認證：POST /music/api/v1/user/password-login {username, password: sha256(password)} →
//    {userToken, user}；後續請求帶 Cookie: music-token={userToken}（不再使用 authx 簽名頭）
//  - 響應信封：{ code, msg, data }，code ∈ {0, 200} 視為成功；code 120001 = 賬號或密碼錯誤
//  - 播放流：GET /music/api/v1/track/stream?guid= 直接回原始音訊檔案（實測 200 audio/x-flac），不分音質
//
// FN Connect 中繼（外網登入）：
//  - 飛牛有兩個中繼叢集：5ddd.com（新）與 fnos.net（舊），兩者並存，一個 FN ID 只開在其中一個上
//    （NAS 端「設定 → 遠端訪問」裡選叢集）。
//  - 登入框整段只填一個 FN ID（DNS 標籤字元，不含協議 / 埠 / 路徑）→ 先試 https://<fnid>.5ddd.com，
//    沒拿到 fnOS 的答覆（解析不到、連不上、回的不是 JSON）再試 https://<fnid>.fnos.net；填 IP / 域名 / 帶協議或埠的地址（含 http://mynas 這類
//    區域網單段主機名）→ 原樣走區域網直連。
//  - 網頁入口的路徑式寫法 5ddd.com/<fnid>、fnos.net/<fnid>（含 www.）改寫成對應的子域名（路徑式地址回的是網頁，不轉發 API）。
//  - 中繼主機一律走 https、只取主機不留路徑（使用者可能整段複製瀏覽器位址列）。
//  - Cookie: mode=relay 只對 fnos.net 叢集攜帶（每次請求按地址現算，不另存標誌）；5ddd.com 實測不帶即可登入（issue #1149）。
//  - 中繼走公網，證書校驗嚴格（rejectUnauthorized 只對私網自簽名 NAS 放行）。
//
// 安全約定（與桌面端其他平臺的主程序橋一致）：
//  - 伺服器地址與憑據（token）只存在主程序：safeStorage 加密後寫入 store，渲染程序只發操作。
//  - 播放/封面走模組的 _media 路由（folia-mod://fnmusic/_media/stream?guid=…、…/cover?coverId=…）轉發：認證頭即時取自
//    主程序配置，請求 URL 不帶憑據，也不暴露本地 HTTP 代理。遷成模組之前的 folia-fnmusic://stream?…、cover?… 由宿主
//    （受信表的 legacyMediaSchemes）交給同樣的路由，存下的歌的封面照舊能顯示。
//  - 證書校驗只對私網地址放行（自簽名區域網 NAS）；公網 FN Connect 中繼等必須嚴格校驗。
//  - 日誌只走 console.* 加 [FnMusic] 字首，不寫檔案（避免憑據落盤）。

const crypto = require('crypto');
const http = require('http');
const https = require('https');
const { Readable } = require('stream');

// 實測登入與 stream 均不需要 authx 簽名（2026-10-28 服務端驗證），因此不內嵌
// 客戶端標識/金鑰、不為每個請求籤名（與 UPSTREAMS 的約定一致）。
const SUCCESS_CODES = new Set([0, 200]);
const SHA256 = value => crypto.createHash('sha256').update(String(value), 'utf8').digest('hex');
const CONFIG_STORE_KEY = 'fnmusic-config';
// deviceId 不是憑據（登入還要密碼），單獨明文存：登出清掉配置後再登入仍用同一臺裝置，不在 NAS 上多出一臺 Folia。
const DEVICE_STORE_KEY = 'fnmusic-device-id';

// —— FN Connect 中繼（外網登入）支援：登入框填純 FN ID → 依次試兩個叢集的 https://<fnid>.<叢集域名> ——
// 順序即嘗試順序：新叢集 5ddd.com 在前（飛牛要求遷過去，多數 FN ID 在這裡），舊叢集 fnos.net 在後。
// relayCookie：fnos.net 閘道器要求帶 Cookie: mode=relay 才放行（cf25ce57 起的約定）；
// 5ddd.com 實測不帶就能登入（issue #1149），沒驗證過帶上的效果，先不帶。
const RELAY_CLUSTERS = [
  { domain: '5ddd.com', relayCookie: false },
  { domain: 'fnos.net', relayCookie: true },
];
const RELAY_COOKIE = 'mode=relay';

// FN ID 是叢集域名下的一段主機名：只收 DNS 標籤字元。# ? @ \ 之類的字元會被 URL 解析成別的主機或片段，不能拼。
const FN_ID_PATTERN = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i;

/** 智慧識別伺服器地址，返回按順序嘗試的候選地址：整段輸入就是一個 FN ID → 每個叢集一個
 *  https://<fnid>.<叢集域名>（FN Connect 中繼）；其餘原樣返回一個（交給 normalizeBase 補協議/校驗）。
 *  寫了協議、埠、路徑的單段主機名（http://mynas、mynas:5666）照舊直連；localhost 永遠是本機。 */
const resolveServerCandidates = (input) => {
  const s = String(input ?? '').trim();
  if (FN_ID_PATTERN.test(s) && s.toLowerCase() !== 'localhost') {
    return RELAY_CLUSTERS.map(cluster => `https://${s.toLowerCase()}.${cluster.domain}`);
  }
  return [s];
};

/** 主機名所在的 FN Connect 中繼叢集（<fnid>.5ddd.com / <fnid>.fnos.net），不是中繼回 null。 */
const relayClusterOf = (hostname) => {
  const host = String(hostname || '').toLowerCase();
  return RELAY_CLUSTERS.find(cluster => host.endsWith(`.${cluster.domain}`)) ?? null;
};

/** 已規範化的伺服器地址是否要帶 mode=relay：按主機名判定所在叢集，不看路徑。 */
const usesRelayCookie = (base) => {
  try {
    return Boolean(relayClusterOf(new URL(base).hostname)?.relayCookie);
  } catch {
    return false;
  }
};

/** 構造請求 Cookie 頭：token + 中繼標誌（登入請求無 token 時只帶 mode=relay）。 */
const buildAuthCookie = ({ token, relay }) => {
  const parts = [];
  if (token) parts.push(`music-token=${encodeURIComponent(token)}`);
  if (relay) parts.push(RELAY_COOKIE);
  return parts.length ? parts.join('; ') : null;
};

/** 規範化使用者填的伺服器地址：沒寫協議按 http（fnOS 預設 5666 埠是 HTTP），只收 http/https，去掉末尾斜槓。
 *  FN Connect 中繼：路徑式入口 <叢集域名>/<fnid> 改寫成 <fnid>.<叢集域名>；中繼主機一律 https、只留主機。不合法回 null。 */
const normalizeBase = (value) => {
  const raw = String(value || '').trim();
  if (!raw) return null;
  const withScheme = /^[a-z][a-z\d+.-]*:\/\//i.test(raw) ? raw : `http://${raw}`;
  try {
    const url = new URL(withScheme);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    if (!url.hostname) return null;
    // 路徑式入口（瀏覽器裡的 https://5ddd.com/<fnid>）回的是網頁，不轉發 API：改寫成子域名。
    const host = url.hostname.toLowerCase();
    const firstSegment = url.pathname.split('/').filter(Boolean)[0] ?? '';
    const pathCluster = RELAY_CLUSTERS.find(cluster => host === cluster.domain || host === `www.${cluster.domain}`);
    if (pathCluster && FN_ID_PATTERN.test(firstSegment)) {
      return `https://${firstSegment.toLowerCase()}.${pathCluster.domain}`;
    }
    // 中繼走公網：一律 https（使用者漏寫協議時也不明文發密碼摘要），只留主機（API 掛在根路徑，複製來的頁面路徑會拼壞請求）。
    if (relayClusterOf(url.hostname)) {
      return `https://${url.host}`;
    }
    return `${url.origin}${url.pathname}`.replace(/\/+$/, '');
  } catch {
    return null;
  }
};

/** 是否為私網地址（區域網 NAS 常見自簽名證書，僅此類放行證書校驗；公網中繼必須嚴格校驗）。 */
const isPrivateHost = (hostname) => {
  const host = String(hostname || '').toLowerCase().replace(/^\[|\]$/g, '');
  if (host === 'localhost' || host.endsWith('.local')) return true;
  const parts = host.split('.').map(Number);
  if (parts.length === 4 && parts.every(n => Number.isInteger(n) && n >= 0 && n <= 255)) {
    const [a, b] = parts;
    if (a === 127 || a === 10) return true;
    if (a === 192 && b === 168) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 169 && b === 254) return true;
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT 保留段
  }
  return false;
};

const isRecord = value => Boolean(value) && typeof value === 'object' && !Array.isArray(value);

const log = (...args) => console.log('[FnMusic]', ...args);
const warn = (...args) => console.warn('[FnMusic]', ...args);

const encodeQuery = (params) => {
  if (!params) return '';
  const usp = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value != null) usp.set(key, String(value));
  });
  return usp.toString();
};

const requestOnce = (url, { method, headers, body }) => new Promise((resolve, reject) => {
  const parsed = new URL(url);
  const transport = parsed.protocol === 'https:' ? https : http;
  const req = transport.request(parsed, {
    method,
    headers,
    // 只對私網地址（區域網自簽名 NAS）放行證書校驗；公網 FN Connect 中繼等必須嚴格校驗，
    // 防止中間人拿到密碼摘要與 userToken。
    rejectUnauthorized: parsed.protocol !== 'https:' || !isPrivateHost(parsed.hostname),
    timeout: 12000, // 12s 無響應即失敗：NAS 關機/斷網時快速返回錯誤，介面不永久轉圈
  }, res => {
    const chunks = [];
    res.on('data', chunk => chunks.push(chunk));
    res.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      resolve({ status: res.statusCode, raw });
    });
  });
  req.on('timeout', () => {
    req.destroy(new Error(`請求逾時（12 秒）： ${url}`));
  });
  req.on('error', reject);
  if (body !== undefined && body !== null) req.write(body);
  req.end();
});

const parseJsonEnvelope = (raw) => {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    return isRecord(parsed) ? parsed : null;
  } catch {
    return null;
  }
};

/**
 * 發一次請求並解信封。
 * @returns {{ok:true,data:any,status:number} | {ok:false,error:{code?,msg?,status?},status:number}}
 */
const performRequest = async ({
  base, method, path, params, body, token, relay = false,
}) => {
  const pathname = path.startsWith('/') ? path : `/${path}`;
  const query = encodeQuery(params);
  const url = `${base.replace(/\/+$/, '')}${pathname}${query ? `?${query}` : ''}`;
  const headers = { Accept: 'application/json' };
  const authCookie = buildAuthCookie({ token, relay });
  if (authCookie) headers.Cookie = authCookie;
  if (body !== undefined && body !== null) headers['Content-Type'] = 'application/json';
  const payload = body === undefined || body === null ? undefined : JSON.stringify(body);

  let response;
  try {
    response = await requestOnce(url, { method, headers, body: payload });
  } catch (error) {
    log(`FAIL ${method} ${pathname} query=${query}`, error instanceof Error ? error : new Error(String(error)));
    return {
      ok: false,
      status: 0,
      // errno：Node 的系統錯誤碼（如 ENOTFOUND），登入據此判斷 FN ID 是否不在這個中繼叢集上。
      error: { code: 'network', message: error instanceof Error ? error.message : String(error), errno: error?.code ?? null },
    };
  }
  const envelope = parseJsonEnvelope(response.raw);
  if (envelope && typeof envelope.code === 'number' && !SUCCESS_CODES.has(envelope.code)) {
    log(`BIZ-ERR ${method} ${pathname} query=${query} status=${response.status} code=${envelope.code} msg=${envelope.msg || ''}`);
    return {
      ok: false,
      status: response.status,
      error: { code: envelope.code, message: envelope.msg || `飛牛音樂服務錯誤，代碼：${envelope.code}` },
    };
  }
  if (!response.raw || !envelope) {
    log(`BAD-RESP ${method} ${pathname} query=${query} status=${response.status}`);
    return {
      ok: false,
      status: response.status,
      error: { code: 'invalid-response', message: response.raw?.slice(0, 200) || '伺服器未傳回內容。' },
    };
  }
  log(`OK ${method} ${pathname} query=${query} status=${response.status} dataKeys=${Object.keys(envelope.data || {}).join(',')}`);
  return { ok: true, status: response.status, data: envelope.data ?? null };
};

/**
 * 主程序橋。伺服器地址與 token 用 safeStorage 加密存進 store（渲染程序只發操作）。
 * mediaUrl(name)：媒體路由的地址（main 入口交 api.media.url），stream / coverUrl 在它後面接查詢串。
 * @param {{ store: { get(key: string): unknown, set(key: string, value: unknown): void, delete?(key: string): void },
 *   safeStorage: { isEncryptionAvailable(): boolean, encryptString(text: string): Buffer, decryptString(sealed: Buffer): string,
 *   getSelectedStorageBackend?(): string }, mediaUrl: (name: 'stream' | 'cover') => string }} deps
 */
const createFnmusicApiBridge = ({ store, safeStorage, mediaUrl }) => {

  // 系統級加密不可用時的執行時配置（與其它主程序橋一致：加密不可用/基本儲存時只在本次執行內儲存）。
  let memoryConfig = null;
  const canEncrypt = () => Boolean(safeStorage?.isEncryptionAvailable && safeStorage.isEncryptionAvailable()) &&
    safeStorage.getSelectedStorageBackend?.() !== 'basic_text';

  const readConfig = () => {
    if (memoryConfig) return memoryConfig;
    const encoded = store.get(CONFIG_STORE_KEY);
    if (!encoded) return null;
    try {
      if (!canEncrypt()) return null;
      return JSON.parse(safeStorage.decryptString(Buffer.from(String(encoded), 'base64')));
    } catch (error) {
      // 日誌交錯誤本體（棧/欄位都在），不只 message。
      warn('無法解密已儲存的飛牛配置（可能換了機器金鑰）:', error);
      return null;
    }
  };
  const writeConfig = (config) => {
    if (config && canEncrypt()) {
      const encrypted = safeStorage.encryptString(JSON.stringify(config));
      store.set(CONFIG_STORE_KEY, encrypted.toString('base64'));
      memoryConfig = config;
    } else if (config) {
      // 系統級加密不可用：退回只在本次執行內儲存（不落盤）。
      memoryConfig = config;
    } else {
      if (typeof store.delete === 'function') {
        store.delete(CONFIG_STORE_KEY);
      } else {
        store.set(CONFIG_STORE_KEY, undefined);
      }
      memoryConfig = null;
    }
  };
  // 播放/封面轉發：把媒體路由的讀轉發到 NAS（認證頭從主程序配置即時取，
  // 自簽名私網證書放行）。返回 protocol.handle 需要的 Response。
  const forwardUpstream = (config, pathname, params, { range } = {}) => new Promise((resolve) => {
    const targetUrl = new URL(`${config.base.replace(/\/+$/, '')}${pathname}`);
    for (const [key, value] of Object.entries(params)) {
      if (value != null) targetUrl.searchParams.set(key, String(value));
    }
    const headers = { Accept: '*/*' };
    const authCookie = buildAuthCookie({ token: config.token, relay: usesRelayCookie(config.base) });
    if (authCookie) headers.Cookie = authCookie;
    if (range) headers.Range = range;
    const transport = targetUrl.protocol === 'https:' ? https : http;
    const upstream = transport.request(targetUrl, {
      method: 'GET',
      headers,
      // 只對私網地址（區域網自簽名 NAS）放行證書校驗；公網必須嚴格校驗，防止中間人竊取 token。
      rejectUnauthorized: targetUrl.protocol !== 'https:' || !isPrivateHost(targetUrl.hostname),
      timeout: 12000, // 12s 無響應即失敗：NAS 關機/斷網時快速返回錯誤，不掛死播放/封面請求
    }, (up) => {
      // 上面的 timeout 是套接字空閒超時，只用來等響應頭；響應開始後關掉它——播放暫停時 Chromium 不再讀，
      // 背壓會讓上游空閒遠超 12s，不關會在暫停後把流掐斷。
      upstream.setTimeout(0);
      const out = {
        'Content-Type': up.headers['content-type'] || 'application/octet-stream',
        'Access-Control-Allow-Origin': '*',
      };
      if (up.headers['content-length']) out['Content-Length'] = up.headers['content-length'];
      if (up.headers['accept-ranges']) out['Accept-Ranges'] = up.headers['accept-ranges'];
      if (up.headers['content-range']) out['Content-Range'] = up.headers['content-range'];
      // Readable.toWeb 在 cancel 時本身會銷燬源流（渲染層拖進度條/切歌即可斷開上游），無需覆蓋。
      resolve(new Response(Readable.toWeb(up), { status: up.statusCode || 200, headers: out }));
    });
    upstream.on('timeout', () => {
      upstream.destroy(new Error(`上游請求逾時（12 秒）： ${targetUrl}`));
    });
    upstream.on('error', (error) => {
      warn('上游請求失敗:', error instanceof Error ? error : new Error(String(error)));
      resolve(new Response(null, { status: 502, headers: { 'Access-Control-Allow-Origin': '*' } }));
    });
    upstream.end();
  });

  const denied = (status) => new Response(null, { status, headers: { 'Access-Control-Allow-Origin': '*' } });

  /** 媒體路由 stream 的處理函式（api.media.serve 交來的一次讀）：?guid= 指哪首歌，Range 原樣帶上。 */
  const serveStream = async ({ query, range }) => {
    const config = readConfig();
    if (!config?.base) return denied(403);
    const guid = query?.guid;
    if (!guid) return denied(400);
    // 2026-10-28 服務端實測：track/stream 不帶 authx 同樣返回音訊（200 audio/x-flac）。
    return forwardUpstream(config, '/music/api/v1/track/stream', { guid }, { range: range || undefined });
  };

  /** 媒體路由 cover 的處理函式：?coverId=（與可選的 &size=）。 */
  const serveCover = async ({ query }) => {
    const config = readConfig();
    if (!config?.base) return denied(403);
    const coverId = query?.coverId;
    if (!coverId) return denied(400);
    const params = { coverId };
    if (query.size) params.size = query.size;
    return forwardUpstream(config, '/music/api/v1/static/cover', params);
  };

  return {
    /** 媒體路由 stream、cover 的處理函式（main 入口交給 api.media.serve）。 */
    serveStream,
    serveCover,
    /** 當前橋狀態：是否已配置、是否已登入（登入態由渲染層通過 getStatus 感知）。 */
    getStatus() {
      const config = readConfig();
      return {
        available: true,
        configured: Boolean(config?.base),
        authenticated: Boolean(config?.token),
        base: config?.base ?? null,
        username: config?.username ?? null,
        userId: config?.userId ?? null,
        nickname: config?.nickname ?? null,
      };
    },

    /** 登入：POST /music/api/v1/user/password-login，密碼 SHA-256，成功後加密儲存配置。
     *  伺服器地址支援：區域網直連（IP[:埠]）與 FN Connect 中繼（純 FN ID → 依次試 https://<fnid>.5ddd.com、https://<fnid>.fnos.net）。 */
    async login({ base: rawBase, username, password, deviceId }) {
      if (!rawBase || !username || !password) {
        return { ok: false, status: 0, error: { code: 'invalid-params', message: '請輸入伺服器位址、帳號與密碼。' } };
      }
      // 先識別 FN ID（純短碼 → 各中繼叢集的候選地址），再交給 normalizeBase 補協議/校驗。
      const bases = resolveServerCandidates(rawBase).map(normalizeBase);
      if (!bases.length || bases.some(base => !base)) {
        return { ok: false, status: 0, error: { code: 'invalid-base', message: '伺服器位址無效，請確認後再試一次。' } };
      }
      // 持久複用 deviceId：同一臺機器登入同一 NAS 不產生新裝置（與飛牛網頁端一致）；登出之後也留著。
      const storedDeviceId = store.get(DEVICE_STORE_KEY);
      const effectiveDeviceId = deviceId
        || (typeof storedDeviceId === 'string' && storedDeviceId ? storedDeviceId : '')
        || readConfig()?.deviceId
        || crypto.randomBytes(16).toString('hex');
      let base = bases[0];
      let result = null;
      const failures = [];
      for (const candidate of bases) {
        base = candidate;
        // 中繼地址按叢集決定是否帶 mode=relay（fnos.net 帶，5ddd.com 不帶）；區域網直連不帶。
        const relay = usesRelayCookie(base);
        log(`登入走${relayClusterOf(new URL(base).hostname) ? ' FN Connect 中繼' : '區域網直連'} host=${new URL(base).host}`);
        result = await performRequest({
          base,
          method: 'POST',
          path: '/music/api/v1/user/password-login',
          body: { username, password: SHA256(password), deviceId: effectiveDeviceId },
          relay,
          // 登入介面實測不校驗 authx 簽名（2026-10-28 服務端實測：無 authx 同樣 code 0 登入成功），
          // 全介面也不做簽名（見檔案頭註釋），排除電腦系統時鐘偏差導致簽名校驗失敗的變數。
        });
        // 拿到 fnOS 的 JSON 答覆（登入成功，或業務碼如 120001 密碼錯）就是找對了叢集，到此為止。
        // 其餘失敗（域名解析不到、代理 fake-ip 下的連線重置或超時、劫持頁證書不符、網關回的網頁）都換下一個叢集：
        // 不能只認 ENOTFOUND，很多網路對不存在的域名也會給出一個地址。兩個叢集都是飛牛官方的 https 中繼，證書嚴格校驗。
        if (result.ok || typeof result.error?.code === 'number') break;
        failures.push(`${new URL(base).host}: ${result.error?.errno || result.error?.code || 'unknown'}`);
      }
      if (!result.ok && typeof result.error?.code !== 'number' && bases.length > 1) {
        log(`FN Connect 兩個中繼叢集都沒有連上這個 FN ID: ${failures.join('; ')}`);
        return {
          ok: false,
          status: 0,
          error: { code: 'network', message: `FN Connect 無法連線至此 FN ID。請確認 FN ID 是否正確，以及目前網路能否連到中繼站（${failures.join('；')}）`, errno: result.error?.errno ?? null },
        };
      }
      if (!result.ok) return result;
      if (!result.data?.userToken || !result.data?.user) {
        return {
          ok: false,
          status: result.status,
          error: { code: 'invalid-response', message: '飛牛音樂的登入回應缺少必要欄位。' },
        };
      }
      store.set(DEVICE_STORE_KEY, effectiveDeviceId);
      // 賬號身份取登入答覆裡的 user（guid / 暱稱），不只用登入名：兩臺 NAS 上同名的賬號不是同一個人。
      const user = isRecord(result.data.user) ? result.data.user : {};
      const userId = String(user.guid ?? user.id ?? user.uid ?? '');
      const nickname = String(user.name ?? user.nickname ?? user.username ?? '');
      writeConfig({ base, username, token: result.data.userToken, deviceId: effectiveDeviceId, userId, nickname });
      return { ok: true, status: result.status, data: { user: result.data.user } };
    },

    /** 登出：POST /music/api/v1/user/logout，隨後清配置。 */
    async logout() {
      const config = readConfig();
      if (config?.base && config.token) {
        await performRequest({ base: config.base, method: 'POST', path: '/music/api/v1/user/logout', token: config.token, relay: usesRelayCookie(config.base) });
      }
      writeConfig(null);
      return { ok: true, status: 200, data: null };
    },

    /** 通用請求（搜尋/歌詞/歌單等）：path 為完整 API 路徑；base/token 由主程序配置提供。 */
    async request({ path, method, params, body }) {
      const config = readConfig();
      if (!config?.base) {
        return { ok: false, status: 0, error: { code: 'unconfigured', message: '尚未設定飛牛音樂伺服器，請先完成連線設定。' } };
      }
      return performRequest({ base: config.base, method: method || 'GET', path, params, body, token: config.token, relay: usesRelayCookie(config.base) });
    },

    /** 播放地址：媒體路由 stream 的地址（路由即時轉發，URL 不帶憑據）。 */
    async stream({ trackId }) {
      const config = readConfig();
      if (!config?.base) return { ok: false, status: 0, error: { code: 'unconfigured', message: '尚未設定飛牛音樂伺服器，請先完成連線設定。' } };
      // track/stream 回原始檔案，不分音質（協議只驗證過 guid 引數），不轉發音質。
      const q = new URLSearchParams({ guid: trackId });
      return { ok: true, status: 200, data: { url: `${mediaUrl('stream')}?${q.toString()}` } };
    },

    /** 封面地址：媒體路由 cover 的地址（coverId 由歌曲攜帶）。 */
    async coverUrl({ coverId, size }) {
      const config = readConfig();
      if (!config?.base) return { ok: false, status: 0, error: { code: 'unconfigured', message: '尚未設定飛牛音樂伺服器，請先完成連線設定。' } };
      const q = new URLSearchParams({ coverId });
      if (size) q.set('size', String(size));
      return { ok: true, status: 200, data: { url: `${mediaUrl('cover')}?${q.toString()}` } };
    },
  };
};

module.exports = { createFnmusicApiBridge, performRequest, resolveServerCandidates, normalizeBase, buildAuthCookie };
