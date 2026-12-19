export const foliaWebSource = 1;
const name = { 'zh-TW': '非常刀・酷我音樂（測試）', en: 'FeiChangDao · Kuwo (Preview)', ja: 'FeiChangDao・酷我音楽（テスト）', ko: 'FeiChangDao · 쿠워 음악(테스트)' };
export const manifest = { id: 'kuwo-preview', name: 'FeiChangDao · Kuwo', version: '0.1.0',
    sources: [{ id: 'kuwo_preview', name }] };
const short = { 'zh-TW': '酷我測試', en: 'Kuwo QA', ja: '酷我テスト', ko: '쿠워 테스트' };
export const locales = Object.fromEntries(Object.entries(name).map(([lang, full]) => [lang, { sourceName: full, shortName: short[lang] }]));
const errors = new Set(['unavailable', 'invalid-response', 'network', 'not-playable', 'preview-only', 'not-public']);
export function createSource(env) {
    const base = env.web.apiBase;
    const known = new Map();
    async function request(path, params, signal) {
        const search = new URLSearchParams(Object.entries(params).map(([k, v]) => [k, String(v)]));
        let response;
        try { response = await fetch(base + path + '?' + search, { signal, credentials: 'same-origin' }); }
        catch (cause) { throw env.error('network', '無法連線至酷我測試音源。', { cause }); }
        let body;
        try { body = await response.json(); }
        catch { throw env.error('invalid-response', '酷我測試音源回應格式不正確。', { httpStatus: response.status }); }
        if (!response.ok) throw env.error(errors.has(body.code) ? body.code : 'unavailable',
            body.message || '酷我測試音源暫時無法提供此曲目。', { httpStatus: response.status });
        return body;
    }
    return {
        id: 'kuwo_preview', displayName: env.text('sourceName'), shortName: env.text('shortName'),
        mark: { letter: '酷', color: '#a16207' },
        capabilities: {
            'search@1': { async searchSongs(query, limit, offset) {
                const page = await request('/search', { query, limit, offset });
                for (const song of page.items) {
                    if (known.size >= 300) known.delete(known.keys().next().value);
                    known.set(song.id, song);
                }
                return page;
            } },
            'songs@1': { getSong: async (id) => known.get(id) ?? null },
            'playback.audio@1': { audioQualityLevels: ['standard'], async getAudioSource(song) {
                if (typeof song.data?.selection !== 'string') return null;
                return request('/resolve', { selection: song.data.selection });
            } },
        },
    };
}
