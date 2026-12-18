const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;
const WATCH_HOSTS = new Set(['music.youtube.com', 'www.youtube.com', 'youtube.com']);

export function readYouTubeVideoId(input: string): string | null {
    let url: URL;
    try { url = new URL(input.trim()); } catch { return null; }
    if (url.protocol !== 'https:' || url.username || url.password || url.port) return null;
    let id: string | null = null;
    if (WATCH_HOSTS.has(url.hostname) && url.pathname === '/watch') {
        const ids = url.searchParams.getAll('v');
        if (ids.length === 1) [id] = ids;
    } else if (url.hostname === 'youtu.be') {
        id = url.pathname.slice(1);
    }
    return id && VIDEO_ID.test(id) ? id : null;
}

export function buildOfficialYouTubeVideo(id: string) {
    if (!VIDEO_ID.test(id)) return null;
    return {
        embed: `https://www.youtube-nocookie.com/embed/${id}?playsinline=1&controls=1`,
        watch: `https://music.youtube.com/watch?v=${id}`,
    };
}
