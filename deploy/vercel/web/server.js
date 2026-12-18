import express from 'express';
import { webRuntimeConfigResponse } from '../../web/runtimeConfig.mjs';
import generateTheme from '../../../api/generate-theme.js';
import openaiTheme from '../../../api/generate-theme_openai.js';
import segmentLyrics from '../../../api/segment-lyrics.js';
import { createKugouCatalogHandler } from '../../../api/kugou-catalog.js';
import { createServiceGateway, parseInternalWebApiBinding } from '../../../api/folia-service-gateway.js';
import { createMornyePublicHandler, readMornyePublicConfig } from '../../../api/mornye-public.js';
import { fromFetchHandler, serviceError } from '../http.mjs';
import { createAppleMusicDeveloperTokenIssuer } from '../../appleMusic/developerToken.mjs';
import { appleMusicTokenPath, createAppleMusicBrowserTokenRoute } from '../../appleMusic/browserTokenRoute.mjs';

const app = express();
app.disable('x-powered-by');
const raw = express.raw({ type: () => true, limit: '4mb' });
const gateway = createServiceGateway();
const publicLibrary = readMornyePublicConfig();
const appleMusicIssuer = createAppleMusicDeveloperTokenIssuer(process.env);

app.get('/runtime-config.js', fromFetchHandler(async () => webRuntimeConfigResponse({
  env: process.env,
  managedQq: !!parseInternalWebApiBinding(process.env.FOLIA_WEB_API_URL),
  publicLibrary,
  appleMusic: Boolean(await appleMusicIssuer),
})));

app.all(appleMusicTokenPath, fromFetchHandler(async request => createAppleMusicBrowserTokenRoute(await appleMusicIssuer)(request)));
app.all('/api/public-library/*action', fromFetchHandler(createMornyePublicHandler({ config: publicLibrary })));
app.all('/api/kugou-catalog/search', fromFetchHandler(createKugouCatalogHandler()));
app.all(['/api/qq', '/api/qq/*path', '/api/lyric-proxy'], raw, gateway);
app.all('/api/generate-theme', express.json({ limit: '4mb' }), generateTheme);
app.all('/api/generate-theme_openai', raw, fromFetchHandler(openaiTheme));
app.all('/api/segment-lyrics', raw, fromFetchHandler(segmentLyrics));
app.use('/api', (_req, res) => res.sendStatus(404));
app.use(serviceError);

export default app;
