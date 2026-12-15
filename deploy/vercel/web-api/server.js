import express from 'express';
import lyricProxy from '../../../api/lyric-proxy.js';
import youtubeGuest from './youtubeGuest.mjs';
import qq from '../../../api/qq.js';
import { fromFetchHandler, serviceError } from '../http.mjs';

const app = express();
app.disable('x-powered-by');
app.get('/api/youtube-guest', fromFetchHandler(youtubeGuest));
app.all('/api/qq', express.raw({ type: () => true, limit: '4mb' }), fromFetchHandler(qq));
app.all('/api/lyric-proxy',
  express.json({ limit: '4mb' }),
  express.text({ type: ['text/*', 'application/xml'], limit: '4mb' }),
  lyricProxy,
);
app.use(serviceError);
export default app;
