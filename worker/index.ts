import "./bufferGlobal.ts";
import { webRuntimeConfigResponse } from "../deploy/web/runtimeConfig.mjs";
import { createKugouCatalogHandler } from "../api/kugou-catalog.js";
import { handleGenerateTheme } from "./generate-theme.ts";
import { handleGenerateOpenAITheme } from "./generate-theme_openai.ts";
import { handleLyricProxy, type LyricProxyEnv } from "./lyric-proxy.ts";
import { handleSegmentLyrics } from "./segment-lyrics.ts";
import { QQ_API_PREFIX, type QqServerlessEnv, handleQq } from "./qq.ts";

/**
 * QQ 掃碼登入通道的 Durable Object。
 *
 * 匯出它本身不產生任何繫結或遷移：沒有在 `wrangler.jsonc` 裡配 binding 的部署，這就是一個用不到的
 * 匯出，`/login/channels` 也只會宣告微信。想要這條通道的人自己加 binding，理由見 `qq.ts`。
 */
export { QqQrChannel } from "./qqQrChannel.ts";

type Env = {
  ASSETS: {
    fetch(request: Request): Promise<Response>;
  };
  FOLIA_KUGOU_GUEST_CATALOG?: string;
  FOLIA_KUGOU_CATALOG_ORIGIN?: string;
  FOLIA_HEARTHIS_GUEST?: string;
  FOLIA_COMMONS_RECORDINGS_GUEST?: string;
  AI_PROVIDER?: string;
  GEMINI_API_KEY?: string;
  OPENAI_API_KEY?: string;
  OPENAI_API_URL?: string;
  OPENAI_API_MODEL?: string;
  OPENAI_API_TEMPERATURE?: string;
} & QqServerlessEnv & LyricProxyEnv;

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === "/build-info.json") {
      const headers = { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" };
      if (request.method !== "GET" && request.method !== "HEAD") {
        return Response.json({ error: "Method not allowed" }, { status: 405, headers: { ...headers, Allow: "GET, HEAD" } });
      }
      const receipt = await env.ASSETS.fetch(request);
      if (!receipt.ok || !/^application\/json(?:\s*;|$)/iu.test(receipt.headers.get("content-type") ?? "")) {
        await receipt.body?.cancel();
        return Response.json({ error: "Build receipt not found" }, { status: 404, headers });
      }
      return new Response(request.method === "HEAD" ? null : receipt.body, {
        status: receipt.status, headers: { ...headers, "Content-Type": "application/json; charset=utf-8" },
      });
    }

    if (url.pathname === "/runtime-config.js") {
      return webRuntimeConfigResponse({
        env, managedQq: true, qqPlaybackLoginConfigured: Boolean(env.QQ_SESSION_SECRET),
      });
    }

    if (url.pathname === "/api/kugou-catalog/search") {
      return createKugouCatalogHandler({ readOrigin: () => env.FOLIA_KUGOU_CATALOG_ORIGIN })(request);
    }

    if (url.pathname === "/api/generate-theme") {
      return handleGenerateTheme(request, env);
    }

    if (url.pathname === "/api/generate-theme_openai") {
      return handleGenerateOpenAITheme(request, env);
    }

    if (url.pathname === "/api/lyric-proxy") {
      return handleLyricProxy(request, env);
    }

    if (url.pathname === "/api/segment-lyrics") {
      return handleSegmentLyrics(request, env);
    }

    // QQ 路由必須自己兜住異常：這個 worker 同時負責靜態資源與既有三條 API，
    // 讓它整個 throw 會把整站一起帶下去，所以失敗降級成 502 而不是向上冒泡。
    if (url.pathname === QQ_API_PREFIX || url.pathname.startsWith(`${QQ_API_PREFIX}/`)) {
      try {
        return await handleQq(request, env);
      } catch (error) {
        console.error("[worker] qq serverless route failed:", error);
        return new Response(
          JSON.stringify({ code: 502, message: "QQ serverless route failed" }),
          { status: 502, headers: { "content-type": "application/json; charset=utf-8" } },
        );
      }
    }

    if (url.pathname === "/api" || url.pathname.startsWith("/api/")) {
      return Response.json({ error: "Unknown API route" }, { status: 404, headers: { "Cache-Control": "no-store" } });
    }
    return env.ASSETS.fetch(request);
  },
};
