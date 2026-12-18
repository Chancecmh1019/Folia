#!/usr/bin/env node
/**
 * Offline, read-only ytify playback HAR diagnostics. No requests are sent.
 * Never prints media URLs, queries, cookies, headers, or downloaded audio.
 */
import { readFileSync } from 'node:fs';
const ID = 'Ggaks-34Fuc';
const filename = process.argv[2];
if (!filename || process.argv.length !== 3) {
  console.error('Usage: node project/coward-playback-trace.mjs <capture.har>');
  process.exit(2);
}
let entries;
try {
  entries = JSON.parse(readFileSync(filename, 'utf8'))?.log?.entries;
  if (!Array.isArray(entries)) throw new Error('HAR log.entries missing');
} catch (error) {
  console.error('Cannot inspect HAR: ' + error.message);
  process.exit(2);
}
function routeOf(rawUrl) {
  let u;
  try { u = new URL(rawUrl); } catch { return null; }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
  const h = u.hostname.toLowerCase(), p = u.pathname;
  if (h === 'fast-saavn-nine.vercel.app' && p === '/api') return 'saavn-resolver';
  if (h === 'aac.saavncdn.com' || h.endsWith('.saavncdn.com')) return 'saavn-media';
  if (h === 'googlevideo.com' || h.endsWith('.googlevideo.com')) return 'youtube-media';
  if (p === '/api/v1/videos/' + ID) return 'invidious-metadata';
  if (p === '/s/' + ID || p === '/' + ID[0] + '/' + ID.slice(1)) return 'stream-fallback';
  return null;
}
const evidence = [];
for (const entry of entries) {
  const route = routeOf(entry?.request?.url);
  if (!route) continue;
  const u = new URL(entry.request.url);
  const response = entry.response ?? {};
  const size = Number(response.bodySize);
  evidence.push({
    route, hostname: u.hostname, status: Number(response.status) || 0,
    mimeType: String(response.content?.mimeType ?? '').split(';')[0].slice(0, 80),
    bytesReceived: Number.isFinite(size) && size > 0 ? size : null,
    startedDateTime: typeof entry.startedDateTime === 'string' ? entry.startedDateTime : null,
  });
}
const media = evidence.filter(x => x.route.endsWith('-media'));
const plausible = media.filter(x =>
  [200, 206].includes(x.status) &&
  !/text\/html|application\/json/i.test(x.mimeType));
const result = {
  recordingIdToVerify: ID, requestsExamined: entries.length,
  evidence, candidateMediaRoutes: [...new Set(plausible.map(x => x.route))],
  soundConfirmed: false, fullRecordingConfirmed: false,
  nextRequired: 'Hear actual Coward original after 00:30 and near 03:05; then verify pause, seek and Folia lyrics.',
  warning: 'HTTP 200/206 and HAR entries do not prove audio was decoded or heard. Never share raw HAR with cookies/tokens.',
};
console.log(JSON.stringify(result, null, 2));
if (!plausible.length) process.exitCode = 1;
