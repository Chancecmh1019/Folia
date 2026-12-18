const SLUG = '[a-z0-9][a-z0-9_-]{0,119}';
const TRACK_PATH = new RegExp(`^/(${SLUG})/(${SLUG})/?$`, 'u');
const PUBLIC_HOSTS = new Set(['soundcloud.com', 'www.soundcloud.com']);
const PLATFORM_PATHS = new Set(['discover', 'search', 'you', 'upload', 'settings', 'stream', 'pages', 'charts']);

export function buildSoundCloudPublicWidget(input: string) {
    let url: URL;
    try { url = new URL(input.trim()); } catch { return null; }
    if (url.protocol !== 'https:' || url.username || url.password || url.port || !PUBLIC_HOSTS.has(url.hostname)) return null;
    const track = TRACK_PATH.exec(url.pathname);
    if (!track || url.searchParams.has("secret_token") || PLATFORM_PATHS.has(track[1]) || track[2] === 'sets') return null;
    // Only canonical public track links are accepted. Never relay a private
    // share token or accept a third-party redirect into the widget.
    const watch = `https://soundcloud.com/${track[1]}/${track[2]}`;
    const embed = new URL('https://w.soundcloud.com/player/');
    embed.searchParams.set('url', watch);
    embed.searchParams.set('auto_play', 'false');
    return { watch, embed: embed.href };
}
