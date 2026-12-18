/** A visible, opt-in player experiment. Never extracts or relays the remote audio stream. */
export const buildYtifyGuestPage = (query: string): string => {
    const page = new URL('https://ytify.pp.ua/');
    const text = query.trim();
    if (!text || text.length > 100 || /:\/\/|[\u0000-\u001f\u007f]/u.test(text)) return page.href;
    page.searchParams.set('q', text);
    page.searchParams.set('f', 'song');
    return page.href;
};
