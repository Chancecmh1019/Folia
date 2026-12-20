/**
 * @name Folia 假音源（只給實測用）
 * @description 自己寫的假指令碼：向本機的假服務要地址。不是任何真實的洛雪自定義源
 * @version 1.0.0
 * @author folia-test
 */
// test/manual/fakeSourceNetwork/lxmusic/fake-source.js
// 桌面實測時匯入的假指令碼，寫法照洛雪自定義源的介面（globalThis.lx）。它只認本機的假服務
// （test/manual/fakeSourceNetwork/lxmusic.mjs，必須起在 39877 埠），出不了這臺機器。
const { EVENT_NAMES, request, on, send } = globalThis.lx;

const API = 'http://127.0.0.1:39877/lx/url';

const ask = (url) => new Promise((resolve, reject) => {
    request(url, { method: 'GET', timeout: 10000 }, (error, response) => {
        if (error) return reject(error);
        if (response.statusCode !== 200 || !response.body || response.body.code !== 200) {
            return reject(new Error((response.body && response.body.msg) || 'no url'));
        }
        resolve(response.body.url);
    });
});

on(EVENT_NAMES.request, ({ source, action, info }) => {
    if (action !== 'musicUrl') return Promise.reject(new Error('unsupported action'));
    const id = encodeURIComponent(info.musicInfo.songmid);
    return ask(`${API}?source=${source}&quality=${encodeURIComponent(info.type)}&id=${id}`);
});

send(EVENT_NAMES.inited, {
    openDevTools: false,
    sources: {
        kw: { name: 'kw', type: 'music', actions: ['musicUrl'], qualitys: ['128k', '320k'] },
    },
});
