import express from 'express';
import generateTheme from '/app/api/generate-theme.js';
import generateOpenAiTheme from '/app/api/generate-theme_openai.js';
import lyricProxy from '/app/api/lyric-proxy.js';
import segmentLyrics from '/app/api/segment-lyrics.js';

// 當前檔案：把現有 Node 風格處理器裝配為 Docker 常駐 HTTP 服務。
//
// api-ts/ 下的處理器有兩種呼叫約定，編譯進 api/ 之後依然並存，這裡必須分開對待：
//   - Node 風格 `(req, res)` —— generate-theme、lyric-proxy，Express 可以直接掛。
//   - Edge 風格 `(Request) => Response` —— generate-theme_openai、segment-lyrics，
//     必須經 `fromEdge` 適配。直接掛的話處理器會去調 Express 上不存在的 `req.json()`，
//     而它返回的 Response 也沒有人寫回響應。
// body 解析器因此按路由掛而不是全域性 `app.use`：Edge 路由要的是沒被解析過的原始位元組。

const REQUEST_BODY_LIMIT = '4mb';

// 逐跳頭由 Node 自己管理，轉成 fetch Request / 寫回 Express 時都要丟掉。
const HOP_BY_HOP_HEADERS = new Set([
    'connection',
    'keep-alive',
    'transfer-encoding',
    'upgrade',
    'content-length',
    'host',
]);

const toFetchHeaders = (nodeHeaders) => {
    const headers = new Headers();

    for (const [key, value] of Object.entries(nodeHeaders)) {
        if (value === undefined || HOP_BY_HOP_HEADERS.has(key.toLowerCase())) continue;
        for (const item of Array.isArray(value) ? value : [value]) {
            headers.append(key, item);
        }
    }

    return headers;
};

const fromEdge = (handler) => async (req, res, next) => {
    try {
        const origin = `${req.protocol}://${req.get('host') ?? 'localhost'}`;
        // express.raw 在沒有 body 時給出空 Buffer，而給 GET/HEAD 帶 body 構造 Request 會直接拋。
        const body = Buffer.isBuffer(req.body) && req.body.length > 0 ? req.body : undefined;
        const response = await handler(new Request(new URL(req.originalUrl, origin), {
            method: req.method,
            headers: toFetchHeaders(req.headers),
            body,
        }));

        res.status(response.status);
        response.headers.forEach((value, key) => {
            if (!HOP_BY_HOP_HEADERS.has(key.toLowerCase())) {
                res.setHeader(key, value);
            }
        });
        res.end(Buffer.from(await response.arrayBuffer()));
    } catch (error) {
        next(error);
    }
};

// Navidrome 預置憑據：三項都填才生效。只缺一兩項多半是填漏了，啟動時報出來，端點照常返回未配置。
const readNavidromePreset = () => {
    const serverUrl = (process.env.NAVIDROME_URL || '').trim().replace(/\/+$/, '');
    const username = (process.env.NAVIDROME_USERNAME || '').trim();
    const password = process.env.NAVIDROME_PASSWORD || '';
    const filled = [serverUrl, username, password].filter(Boolean).length;
    if (filled === 0) return null;
    if (filled < 3) {
        console.warn('[folia-web-api] NAVIDROME_URL / NAVIDROME_USERNAME / NAVIDROME_PASSWORD must all be set; Navidrome preset disabled.');
        return null;
    }
    // 瀏覽器拿它直接發請求，漏寫協議會變成相對路徑，每個請求都悄悄失敗。
    let protocol = '';
    try {
        protocol = new URL(serverUrl).protocol;
    } catch {
        // 解析失敗按無效處理
    }
    if (protocol !== 'http:' && protocol !== 'https:') {
        console.warn(`[folia-web-api] NAVIDROME_URL must be an absolute http(s) URL, got "${serverUrl}"; Navidrome preset disabled.`);
        return null;
    }
    return { serverUrl, username, password };
};
const navidromePreset = readNavidromePreset();

const app = express();
const port = Number(process.env.PORT || 3000);

app.disable('x-powered-by');
app.set('trust proxy', true);

const jsonBody = express.json({ limit: REQUEST_BODY_LIMIT });
const textBody = express.text({ type: ['text/*', 'application/xml'], limit: REQUEST_BODY_LIMIT });
const rawBody = express.raw({ type: () => true, limit: REQUEST_BODY_LIMIT });

app.get('/api/healthz', (_req, res) => {
    res.json({ ok: true, service: 'folia-web-api' });
});
// 能訪問 gateway 的人都能讀到這組憑據：Subsonic 的 token 要在瀏覽器裡用明文密碼算，沒法只下發雜湊。
// 來源限制在 gateway；這裡只認一種精確寫法（區分大小寫、不吃結尾斜槓），不給路徑變體留繞過的口子。
const navidromePresetRouter = express.Router({ caseSensitive: true, strict: true });
navidromePresetRouter.get('/api/navidrome-preset', (_req, res) => {
    res.set('Cache-Control', 'no-store');
    res.json(navidromePreset ? { configured: true, ...navidromePreset } : { configured: false });
});
app.use(navidromePresetRouter);
app.all('/api/generate-theme', jsonBody, generateTheme);
app.all('/api/generate-theme_openai', rawBody, fromEdge(generateOpenAiTheme));
app.all('/api/segment-lyrics', rawBody, fromEdge(segmentLyrics));
app.all('/api/lyric-proxy', jsonBody, textBody, lyricProxy);

app.use((error, _req, res, _next) => {
    console.error('[folia-web-api] Unhandled request error:', error);
    res.status(500).json({ error: 'Internal Server Error' });
});

app.listen(port, '0.0.0.0', () => {
    console.log(`[folia-web-api] listening on 0.0.0.0:${port}`);
});
