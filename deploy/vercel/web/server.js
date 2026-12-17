import express from 'express';
import generateTheme from '../../../api/generate-theme.js';
import openaiTheme from '../../../api/generate-theme_openai.js';
import segmentLyrics from '../../../api/segment-lyrics.js';
import { createKugouCatalogHandler } from '../../../api/kugou-catalog.js';
import { createServiceGateway } from '../../../api/folia-service-gateway.js';
import { fromFetchHandler, serviceError } from '../http.mjs';

const app = express();
app.disable('x-powered-by');
const raw = express.raw({ type: () => true, limit: '4mb' });
const gateway = createServiceGateway();

app.all('/api/kugou-catalog/search', fromFetchHandler(createKugouCatalogHandler()));
app.all(['/api/qq', '/api/qq/*path', '/api/lyric-proxy'], raw, gateway);
app.all('/api/generate-theme', express.json({ limit: '4mb' }), generateTheme);
app.all('/api/generate-theme_openai', raw, fromFetchHandler(openaiTheme));
app.all('/api/segment-lyrics', raw, fromFetchHandler(segmentLyrics));
app.use('/api', (_req, res) => res.sendStatus(404));
app.use(serviceError);

export default app;
