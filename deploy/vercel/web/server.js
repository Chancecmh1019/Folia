import express from 'express';
import generateTheme from '../../../api/generate-theme.js';
import openaiTheme from '../../../api/generate-theme_openai.js';
import segmentLyrics from '../../../api/segment-lyrics.js';
import { createKugouCatalogHandler, parseKugouCatalogOrigin } from '../../../api/kugou-catalog.js';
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
const issueAppleMusicToken = createAppleMusicDeveloperTokenIssuer();

app.get('/runtime-config.js', (_req, res) => {
  const flag = process.env.FOLIA_KUGOU_GUEST_CATALOG;
  const managedQq = !!parseInternalWebApiBinding(process.env.FOLIA_WEB_API_URL);
  const config = { qqGuestCatalogOnly: managedQq, mornyePublicLibrary: !!publicLibrary, mornyeOnDemand: publicLibrary?.onDemand === true,
    appleMusicWeb: Boolean(issueAppleMusicToken),
    hearthisGuest: process.env.FOLIA_HEARTHIS_GUEST === 'true',
    commonsRecordingsGuest: process.env.FOLIA_COMMONS_RECORDINGS_GUEST === 'true', ...(flag === undefined ? {} : {
    kugouGuestCatalog: flag === 'true' && !!parseKugouCatalogOrigin(process.env.FOLIA_KUGOU_CATALOG_ORIGIN),
  }) };
  // Present only the same-origin public path; never send the private binding URL.
  const qq = managedQq ? '{...previous.musicApiBases, qq: "/api/qq"}' : 'previous.musicApiBases';
  res.type('application/javascript').set('Cache-Control', 'no-store').set('X-Content-Type-Options', 'nosniff')
    .send(`{const previous = window.__FOLIA_RUNTIME_CONFIG__ || {}; ` +
      `window.__FOLIA_RUNTIME_CONFIG__ = {...previous, ...${JSON.stringify(config)}, musicApiBases: ${qq}};}\n`);
});

app.all(appleMusicTokenPath, fromFetchHandler(createAppleMusicBrowserTokenRoute(issueAppleMusicToken)));
app.all('/api/public-library/*action', fromFetchHandler(createMornyePublicHandler({ config: publicLibrary })));
app.all('/api/kugou-catalog/search', fromFetchHandler(createKugouCatalogHandler()));
app.all(['/api/qq', '/api/qq/*path', '/api/lyric-proxy'], raw, gateway);
app.all('/api/generate-theme', express.json({ limit: '4mb' }), generateTheme);
app.all('/api/generate-theme_openai', raw, fromFetchHandler(openaiTheme));
app.all('/api/segment-lyrics', raw, fromFetchHandler(segmentLyrics));
app.use('/api', (_req, res) => res.sendStatus(404));
app.use(serviceError);

export default app;
