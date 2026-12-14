import { fileURLToPath } from 'node:url';
import express from 'express';
import generateTheme from '../../../api/generate-theme.js';
import openaiTheme from '../../../api/generate-theme_openai.js';
import segmentLyrics from '../../../api/segment-lyrics.js';
import { createServiceGateway } from '../../../api/folia-service-gateway.js';
import { fromFetchHandler, serviceError } from '../http.mjs';

const app = express();
app.disable('x-powered-by');
const raw = express.raw({ type: () => true, limit: '4mb' });
const gateway = createServiceGateway();

app.all(['/api/qq', '/api/qq/*path', '/api/lyric-proxy'], raw, gateway);
app.all('/api/generate-theme', express.json({ limit: '4mb' }), generateTheme);
app.all('/api/generate-theme_openai', raw, fromFetchHandler(openaiTheme));
app.all('/api/segment-lyrics', raw, fromFetchHandler(segmentLyrics));
app.use('/api', (_req, res) => res.sendStatus(404));
// In deployed Vercel projects, the same directory is served by its CDN.
app.use(express.static(fileURLToPath(new URL('./public', import.meta.url))));
app.use(serviceError);

export default app;
