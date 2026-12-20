import handleRequest, { type QqQrRelay, type QrEvent } from '@yakult-green-tea/qq-music-api/serverless';

// worker/qq.ts

/**
 * QQ 音樂 API 的 serverless 接入層。
 *
 * 後端 3.0.0 的 `./serverless` 匯出只認識自己的路徑（`/login/status`、`/getMusicPlay/:songmid` …），
 * 不知道宿主把它掛在哪個字首下。兩個平臺的字首都是 `/api/qq`，差別只在怎麼把子路徑送進來：
 * Workers receives the original pathname through run_worker_first.
 * 兩邊最後都收斂到這裡的 `handleQqServerlessRequest`，平臺差異不外溢到 qqTransport。
 */

export const QQ_API_PREFIX = '/api/qq';

// 後端 `ServerlessEnv` 只讀這兩個 secret；未設 `QQ_SESSION_SECRET` 時登入路由回 501、曲庫路由照常，
// 絕不自動生成（那會讓「重啟即掉登入」這個 bug 換個地方原樣重現）。
export type QqServerlessEnv = {
  QQ_SESSION_SECRET?: string;
  QQ_SESSION_SECRET_PREVIOUS?: string;
  /**
   * QQ 掃碼登入通道的 Durable Object namespace。**可選**：沒繫結就只有微信，這是能力宣告不是錯誤。
   * binding 不在入庫的 `wrangler.jsonc` 裡——那個檔案是 README 一鍵部署按鈕消費的，DO migration
   * 一旦入庫就套用到每一個點按鈕的人，而且 migration 有黏性（日後移除得再寫一條 delete migration）。
   * 想要這條通道的人按 `deploy/docker/qq-api/README.md` 自己加上 binding。
   */
  QQ_QR_CHANNEL?: DurableObjectNamespaceLike;
};

/** 只宣告用得到的那兩個成員；儲存庫沒裝 `@cloudflare/workers-types`。 */
type DurableObjectNamespaceLike = {
  idFromName(name: string): DurableObjectIdLike;
  get(id: DurableObjectIdLike): { fetch(request: Request): Promise<Response> };
};

type DurableObjectIdLike = { toString(): string };

/**
 * 二維碼在 DO 名稱空間裡的名字。
 *
 * 不直接用 `qrcodeID`：它就印在二維碼圖裡，任何掃過的人都知道。雖然對外只有握著合法 `unikey` 的
 * 請求才進得來，但把物件名做成不可猜是零成本的縱深，順帶也不用擔心上游哪天換了 ID 的字元集。
 */
const channelName = async (qrcodeId: string, secret: string): Promise<string> => {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const mac = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`qr:${qrcodeId}`));
  return [...new Uint8Array(mac)].map(byte => byte.toString(16).padStart(2, '0')).join('');
};

/**
 * 把 Durable Object 包成後端認識的中性 `QqQrRelay`。
 *
 * 平臺細節（namespace、id 推導、DO 的 fetch 協議）全部留在這一層，包那邊只看到四個方法——正是
 * 兩個儲存庫的分工：協議與 codec 在 `qq-music-api`，binding 與 Cloudflare 路由在這裡。
 */
const createDurableObjectRelay = (namespace: DurableObjectNamespaceLike, secret: string): QqQrRelay => {
  const call = async (qrcodeId: string, operation: string, body?: unknown): Promise<Response> => {
    const stub = namespace.get(namespace.idFromName(await channelName(qrcodeId, secret)));
    // URL 的 origin 無意義，DO 只看 pathname；用 `https://qq-qr-channel` 讓日誌裡一眼看得出來。
    return stub.fetch(
      new Request(`https://qq-qr-channel${operation}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body ?? {}),
      }),
    );
  };
  const expectOk = async (response: Response, what: string): Promise<Record<string, unknown>> => {
    if (!response.ok) throw new Error(`QQ QR channel ${what} failed: HTTP ${response.status}`);
    return (await response.json()) as Record<string, unknown>;
  };
  return {
    open: async (qrcodeId, image, ttlMs) => {
      await expectOk(await call(qrcodeId, '/open', { qrcodeId, image, ttlMs }), 'open');
    },
    image: async qrcodeId => String((await expectOk(await call(qrcodeId, '/image'), 'image')).image ?? ''),
    poll: async (qrcodeId, budgetMs) => {
      const body = await expectOk(await call(qrcodeId, '/poll', { budgetMs }), 'poll');
      return Array.isArray(body.events) ? (body.events as QrEvent[]) : [];
    },
    close: async qrcodeId => {
      await expectOk(await call(qrcodeId, '/close'), 'close');
    },
  };
};

/**
 * 有 binding **且**有 secret 才提供 relay。
 *
 * 也要 secret 是因為物件名是用它派生的；而且沒有 secret 時登入路由本來就回 501，此時宣告一條
 * 點進去必定失敗的通道只會讓人白掃一次。
 */
const relayFor = (env: QqServerlessEnv): QqQrRelay | undefined =>
  env.QQ_QR_CHANNEL && env.QQ_SESSION_SECRET
    ? createDurableObjectRelay(env.QQ_QR_CHANNEL, env.QQ_SESSION_SECRET)
    : undefined;

/**
 * 把宿主字首下的請求還原成後端認識的路徑，再交給 3.0.0 的 `handleRequest`。
 * `pathname` 已經是去掉 `/api/qq` 之後的部分（含前導斜槓），`search` 原樣透傳。
 */
export async function handleQqServerlessRequest(
  request: Request,
  pathname: string,
  search: string,
  env: QqServerlessEnv,
): Promise<Response> {
  const origin = new URL(request.url).origin;
  const target = new URL(`${pathname.startsWith('/') ? pathname : `/${pathname}`}${search}`, origin);
  // 用原請求構造新請求，method / headers / body 全部保留：`X-QQ-Session` 就是靠這裡帶到後端的。
  // 第三個引數是宿主能力，不是環境變數：`env` 是每個平臺都產得出的字串表，binding 不是字串。
  return handleRequest(
    new Request(target, request),
    {
      QQ_SESSION_SECRET: env.QQ_SESSION_SECRET,
      QQ_SESSION_SECRET_PREVIOUS: env.QQ_SESSION_SECRET_PREVIOUS,
    },
    { qqRelay: relayFor(env) },
  );
}

/** Cloudflare 入口：`run_worker_first: ["/api/*"]` 會把原始 pathname 原樣送到這裡。 */
export async function handleQq(request: Request, env: QqServerlessEnv): Promise<Response> {
  const url = new URL(request.url);
  const rest = url.pathname.slice(QQ_API_PREFIX.length);
  return handleQqServerlessRequest(request, rest || '/', url.search, env);
}
