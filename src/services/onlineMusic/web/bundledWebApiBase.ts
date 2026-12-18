// The deployer may set a same-origin path at runtime without rebuilding Web.
// Cross-origin services remain an intentional build-time choice. Never accept
// a query string or embedded credentials in a public configuration value.
export function resolveBundledWebApiBase(runtime: unknown, build: unknown, pageProtocol = 'https:'): string {
    const pathOnly = (value: unknown): string | null => {
        if (typeof value !== 'string') return null;
        const text = value.trim();
        if (!/^\/[a-z0-9_-]+(?:\/[a-z0-9_-]+)*\/?$/i.test(text)) return null;
        return text.replace(/\/$/, '');
    };
    if (runtime !== undefined) return pathOnly(runtime) ?? '';
    const relative = pathOnly(build);
    if (relative !== null) return relative;
    if (typeof build !== 'string' || !/^https?:\/\//i.test(build.trim()) || /[\\?#]/.test(build)) return '';
    try {
        const url = new URL(build.trim());
        if (url.username || url.password || url.search || url.hash) return '';
        if (url.protocol !== 'https:' && !(url.protocol === 'http:' && pageProtocol === 'http:')) return '';
        return url.href.replace(/\/+$/, '');
    } catch {
        return '';
    }
}

// Runtime config can turn off a Vite default (for example when its backend is
// unavailable). Only a literal boolean may override a deployment's build flag.
export function resolveBundledGuestCatalog(runtime: unknown, build: unknown): boolean {
    return runtime === undefined ? build === 'true' : runtime === true;
}
