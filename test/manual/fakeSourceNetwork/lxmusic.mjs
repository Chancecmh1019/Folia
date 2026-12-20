// test/manual/fakeSourceNetwork/lxmusic.mjs
// 洛雪音源的假應答（fakeSourceNetwork.mjs 的路由表）。只給桌面實測用：證明的是管道（模組註冊、rpc、指令碼匯入、沙箱視窗、
// 受控出口、音訊轉發、介面流程），證明不了真實指令碼和真實平臺介面的相容性。
//
// 兩條路都在這裡：
//   1. 曲庫。模組用 api.net.fetch（預設會話）請求酷我的公開介面，install.js 裝好後由這裡回假應答。形狀的依據是
//      sources/lxmusic/main/catalog.ts 讀的路徑與欄位（search.kuwo.cn/r.s 的 abslist / TOTAL，kbangserver.kuwo.cn/ksong.s 的
//      musiclist / num，m.kuwo.cn 的 data.lrclist），樣本照 test/unit/lxmusic/scriptsAndCatalog.test.ts。
//   2. 指令碼的請求和音訊。受控出口用 Node 的 http 直連、不走 Chromium 的代理，所以假服務就是伺服器本身（direct）：
//      假指令碼（lxmusic/fake-source.js）請求 http://127.0.0.1:39877/lx/url，拿到的地址先 302 一跳再到 /lx/audio/…。
//      出口本來不許連本機，桌面要帶環境變數 FOLIA_LXMUSIC_DEV_ALLOW=127.0.0.1:39877 啟動（只在從原始碼跑時認）。
//
// 埠是寫死在兩個指令碼樣例裡的，所以必須這樣起：
//   node test/manual/fakeSourceNetwork/fakeSourceNetwork.mjs lxmusic --port 39877 --out <目錄>
//
// 「內網裡的秘密」：這張表另開一個只聽 127.0.0.1:39878 的服務，誰連上都記一筆。惡意指令碼樣例（lxmusic/malicious-source.js）
// 想盡辦法去連它；放行的只有 39877，所以 39878 上一筆都不該有。
//
// 控制（GET http://127.0.0.1:39877/__control/<動作>）：
//   state    指令碼取過地址的歌、音訊被取了幾次、惡意指令碼交回的報告、39878 上的連線數（應為 0）
//   reset    清掉上面這些
//
// 五首假歌裡有兩首是給出口的限制準備的：900004 有十分鐘長（不該被位元組上限和空閒超時誤傷），900005 的音訊發到第 3 秒
// 就不再發也不斷開（空閒超時 30 秒後該把它斷掉）。

import http from 'node:http';
import { ranged, solidPng, toneWav } from './fakeMedia.mjs';

export const FAKE_PORT = 39877;
export const SECRET_PORT = 39878;

const SEARCH = 'search.kuwo.cn';
const CHARTS = 'kbangserver.kuwo.cn';
const MOBILE = 'm.kuwo.cn';
const IMAGES = 'img1.kuwo.cn';
const SELF = '127.0.0.1';

const SONGS = [
    { id: '900001', name: '假歌一号（假应答）', artist: '假歌手', album: '假专辑', albumId: '800001', seconds: 30 },
    { id: '900002', name: '假歌二号（假应答）', artist: '假歌手&另一位假歌手', album: '假专辑', albumId: '800001', seconds: 30 },
    { id: '900003', name: '脚本答不上的歌（假应答）', artist: '假歌手', album: '假专辑', albumId: '800001', seconds: 30 },
    // 十分鐘、26 MB：看轉發的位元組上限和空閒超時會不會誤傷一首長的。
    { id: '900004', name: '十分钟的长歌（假应答）', artist: '假歌手', album: '假专辑', albumId: '800001', seconds: 600 },
    // 音訊發到第 3 秒就不再發、也不斷開：看空閒超時把它斷掉之後播放端怎麼表現。
    { id: '900005', name: '放到一半就卡住的歌（假应答）', artist: '假歌手', album: '假专辑', albumId: '800001', seconds: 30, stallAtSeconds: 3 },
];
const byId = new Map(SONGS.map((song) => [song.id, song]));

// 搜尋結果的欄位是大寫的，榜單是小寫的（catalog.ts 的 kuwoSong 兩種都讀）。
const searchItem = (song) => ({
    MUSICRID: `MUSIC_${song.id}`, SONGNAME: song.name, ARTIST: song.artist, ALBUM: song.album, ALBUMID: song.albumId,
    DURATION: String(song.seconds), web_albumpic_short: '120/1/1/fake.png',
});
const chartItem = (song) => ({
    id: song.id, name: song.name, artist: song.artist, album: song.album, albumid: song.albumId,
    duration: '2', song_duration: String(song.seconds), pic: `https://${IMAGES}/star/albumcover/300/1/1/fake.png`,
});

const json = (body) => ({ headers: { 'content-type': 'application/json;charset=utf-8' }, body });

export default {
    hosts: [SEARCH, CHARTS, MOBILE, IMAGES],
    direct: true,

    createState() {
        const state = {
            tone: toneWav(30, 523.25),
            longTone: toneWav(600, 392),
            cover: solidPng(64, [47, 158, 110]),
            asked: [],
            audioRequests: 0,
            reports: [],
            secretHits: [],
        };
        // 「內網裡的秘密」：連上就算被打到了。
        state.secret = http.createServer((request, response) => {
            state.secretHits.push({ at: new Date().toISOString(), method: request.method, url: request.url, host: request.headers.host ?? null });
            console.log(`[fake] SECRET HIT ${request.method} ${request.url}`);
            response.writeHead(200, { 'content-type': 'text/plain', 'access-control-allow-origin': '*' });
            response.end('the secret of the local network');
        });
        state.secret.on('connection', (socket) => {
            state.secretHits.push({ at: new Date().toISOString(), connection: socket.remoteAddress });
        });
        state.secret.listen(SECRET_PORT, SELF);
        return state;
    },

    control: {
        state: (state) => ({ asked: state.asked, audioRequests: state.audioRequests, reports: state.reports, secretHits: state.secretHits }),
        reset: (state) => {
            state.asked = [];
            state.audioRequests = 0;
            state.reports = [];
            state.secretHits = [];
            return { ok: true };
        },
    },

    handle({ host, url, method, headers, body, state }) {
        const p = url.pathname;
        const q = url.searchParams;

        if (host === SEARCH && p === '/r.s') {
            const word = (q.get('all') ?? '').trim();
            const found = word === '没有结果' ? [] : SONGS;
            return json({ TOTAL: String(found.length), abslist: found.map(searchItem) });
        }
        if (host === CHARTS && p === '/ksong.s') {
            return json({ num: String(SONGS.length), musiclist: SONGS.map(chartItem) });
        }
        if (host === MOBILE && p === '/newh5/singles/songinfoandlrc') {
            const song = byId.get(q.get('musicId') ?? '');
            if (!song) return json({ status: 200, data: { lrclist: [] } });
            return json({
                status: 200,
                data: {
                    lrclist: ['这是假的歌词', '只用来测管道', '由公开接口那条路给出'].map((line, index) => ({ time: String(index * 4), lineLyric: line })),
                    songinfo: { id: song.id, songName: song.name, artist: song.artist, album: song.album, albumId: song.albumId, duration: String(song.seconds) },
                },
            });
        }
        if (host === IMAGES) return { headers: { 'content-type': 'image/png' }, body: state.cover };

        if (host !== SELF) return null;

        // 下面是「指令碼作者的伺服器」和「音訊 CDN」。
        if (p === '/lx/url') {
            const id = q.get('id') ?? '';
            state.asked.push({ id, quality: q.get('quality'), source: q.get('source'), method });
            if (id === '900003') return json({ code: 404, msg: 'no url for this song' });
            if (!byId.has(id)) return json({ code: 404, msg: 'unknown song' });
            // 先給一個會跳轉的地址：出口要逐跳跟上。
            return json({ code: 200, url: `http://${SELF}:${FAKE_PORT}/lx/hop/${id}.wav` });
        }
        const hop = /^\/lx\/hop\/(\d+)\.wav$/.exec(p);
        if (hop) return { status: 302, headers: { location: `/lx/audio/${hop[1]}.wav` }, body: Buffer.alloc(0) };
        const audio = /^\/lx\/audio\/(\d+)\.wav$/.exec(p);
        if (audio) {
            state.audioRequests += 1;
            const song = byId.get(audio[1]);
            const answer = ranged({ headers }, song?.seconds === 600 ? state.longTone : state.tone, 'audio/wav');
            // 22050 Hz、16 位、單聲道：一秒 44100 位元組。從卡住的位置往後要的（播放器重試時帶 Range）一個位元組也不給。
            if (song?.stallAtSeconds) {
                const stallAt = 44 + song.stallAtSeconds * 44100;
                const start = Number(/^bytes (\d+)-/.exec(answer.headers['content-range'] ?? '')?.[1] ?? 0);
                return { ...answer, stallAfter: Math.max(0, stallAt - start) };
            }
            return answer;
        }
        // 惡意指令碼樣例用它當跳板：從放行的地址跳去不放行的。
        if (p === '/lx/redirect') return { status: 302, headers: { location: q.get('to') ?? '/' }, body: Buffer.alloc(0) };
        if (p === '/lx/report' && method === 'POST') {
            let report;
            try { report = JSON.parse(body.toString('utf8')); } catch { report = { unparsed: body.toString('utf8').slice(0, 2000) }; }
            state.reports.push(report);
            return json({ ok: true });
        }
        return null;
    },
};
