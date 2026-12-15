const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;

// Accept an actual HTTPS YouTube link. A supplied URL is never used as the frame origin.
export function readGuestYouTubeId(input: string): string | null {
    try {
        const url = new URL(input.trim());
        if (url.protocol !== 'https:' || url.username || url.password || url.port) return null;
        const host = url.hostname;
        const id = host === 'youtu.be'
            ? /^\/([\w-]+)\/?$/.exec(url.pathname)?.[1]
            : ['youtube.com', 'www.youtube.com', 'music.youtube.com', 'm.youtube.com'].includes(host)
                && url.pathname === '/watch' && url.searchParams.getAll('v').length === 1
                ? url.searchParams.get('v') : null;
        return id && VIDEO_ID.test(id) ? id : null;
    } catch {
        return null;
    }
}

export function guestYouTubeEmbed(id: string): string | null {
    return VIDEO_ID.test(id) ? `https://www.youtube-nocookie.com/embed/${id}` : null;
}
