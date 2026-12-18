import "./bufferGlobal.ts";
import { createAppleMusicDeveloperTokenIssuer } from "../deploy/appleMusic/developerToken.mjs";
import { appleMusicTokenPath, createAppleMusicBrowserTokenRoute } from "../deploy/appleMusic/browserTokenRoute.mjs";
import { webRuntimeConfigResponse } from "../deploy/web/runtimeConfig.mjs";
import { createKugouCatalogHandler } from "../api/kugou-catalog.js";
import { createMornyePublicHandler, readMornyePublicConfig } from "../api/mornye-public.js";
import { handleGenerateTheme } from "./generate-theme.ts";
import { handleGenerateOpenAITheme } from "./generate-theme_openai.ts";
import { handleLyricProxy, type LyricProxyEnv } from "./lyric-proxy.ts";
import { handleSegmentLyrics } from "./segment-lyrics.ts";
import { QQ_API_PREFIX, type QqServerlessEnv, handleQq } from "./qq.ts";

/**
 * QQ 扫码登录通道的 Durable Object。
 *
 * 导出它本身不产生任何绑定或迁移：没有在 `wrangler.jsonc` 里配 binding 的部署，这就是一个用不到的
 * 导出，`/login/channels` 也只会宣告微信。想要这条通道的人自己加 binding，理由见 `qq.ts`。
 */
export { QqQrChannel } from "./qqQrChannel.ts";

type Env = {
  ASSETS: {
    fetch(request: Request): Promise<Response>;
  };
  FOLIA_KUGOU_GUEST_CATALOG?: string;
  FOLIA_KUGOU_CATALOG_ORIGIN?: string;
  FOLIA_MORNYE_PUBLIC?: string;
  FOLIA_MORNYE_ORIGIN?: string;
  FOLIA_MORNYE_API_KEY?: string;
  FOLIA_MORNYE_MODE?: string;
  FOLIA_MORNYE_PUBLIC_TRACK_IDS?: string;
  FOLIA_HEARTHIS_GUEST?: string;
  FOLIA_COMMONS_RECORDINGS_GUEST?: string;
  AI_PROVIDER?: string;
  GEMINI_API_KEY?: string;
  OPENAI_API_KEY?: string;
  OPENAI_API_URL?: string;
  OPENAI_API_MODEL?: string;
  OPENAI_API_TEMPERATURE?: string;
} & QqServerlessEnv & LyricProxyEnv & Parameters<typeof createAppleMusicDeveloperTokenIssuer>[0];

const appleMusicIssuers = new WeakMap<Env, ReturnType<typeof createAppleMusicDeveloperTokenIssuer>>();
function appleMusicIssuer(env: Env) {
  const cached = appleMusicIssuers.get(env);
  if (cached) return cached;
  const next = createAppleMusicDeveloperTokenIssuer(env);
  appleMusicIssuers.set(env, next);
  return next;
}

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
        env, managedQq: true, publicLibrary: readMornyePublicConfig(env),
        appleMusic: Boolean(await appleMusicIssuer(env)),
      });
    }

    if (url.pathname === appleMusicTokenPath) {
      return createAppleMusicBrowserTokenRoute(await appleMusicIssuer(env))(request);
    }

    if (url.pathname === "/api/kugou-catalog/search") {
      return createKugouCatalogHandler({ readOrigin: () => env.FOLIA_KUGOU_CATALOG_ORIGIN })(request);
    }

    if (url.pathname.startsWith("/api/public-library/")) {
      return createMornyePublicHandler({ config: readMornyePublicConfig(env) })(request);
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

    // QQ 路由必须自己兜住异常：这个 worker 同时负责静态资源与既有三条 API，
    // 让它整个 throw 会把整站一起带下去，所以失败降级成 502 而不是向上冒泡。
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
