# Enable QQ Music on Vercel

[繁體中文](qq-vercel.md) · **English** · [日本語](qq-vercel.ja.md) · [한국어](qq-vercel.ko.md)

Folia One builds without a QQ account. This guide covers the optional same-origin QQ provider for maintainers; it does not sign you in or publish a site. Use the separate references for desktop, Docker, or Cloudflare.

## Configure the provider

After deploying the web stack on Vercel, set the following frontend base URL in the environment you intend to test and rebuild. Do not put service secrets in a frontend variable.

```env
VITE_QQ_API_BASE=/api/qq
```

Add a server-only `QQ_SESSION_SECRET` in the same deployment environment. It is not a QQ account, password, or login cookie; generate a new random secret. Do not prefix it with `VITE_`, commit it, or include it in public logs or screenshots. Use different secrets for preview and production and redeploy after changing them. Do not set `FOLIA_WEB_API_URL` manually; Vercel injects the gateway’s private binding.

## Verify configuration, then sign-in and playback

Use an authorized Vercel account to open `/api/qq/login/channels` on your own deployment. It should return JSON, not the Folia home page. Check `data.channels` and `data.configured`: `configured: false` means the server-side configuration is missing; `true` does not verify sign-in or playable media.

Vercel offers QQ web sign-in and WeChat QR sign-in, not QR scanning in the QQ Music app. After configuring it, check sign-in and playback separately using an authorized test account and media. Never use real account credentials as test fixtures or include them in an issue.

If you get the home page or a 404, check the same-origin route and deployed revision. For 502 or 503, inspect gateway and private service status without exposing the service publicly. If only `wechat` is listed, check whether your revision includes QQ web sign-in. A protected preview is sufficient; public access is not required.

[Vercel setup](vercel.en.md) · [QQ Music on other platforms](../qq-music-deployment.md) · [Route tests](../../project/vercel-deployment.test.cjs)
