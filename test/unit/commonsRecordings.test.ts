import { describe, expect, it, vi } from 'vitest';
import { createCommonsRecordingResolver, searchApprovedCommonsRecordings } from '@/services/onlineMusic/web/commonsRecordings';

const audioUrl = 'https://upload.wikimedia.org/wikipedia/commons/2/24/Mozart_-_Eine_kleine_Nachtmusik_-_1._Allegro.ogg';
const liveShape = () => ({
    query: { pages: [{ ns: 6, pageid: 3536953, imageinfo: [{
        sha1: 'ef24a6787216716226ece3f97c33c36ec484295b', mime: 'application/ogg',
        url: audioUrl + '?utm_source=commons.wikimedia.org',
        extmetadata: {
            LicenseUrl: { value: 'https://creativecommons.org/licenses/by-sa/2.0' },
            AttributionRequired: { value: 'true' },
            Restrictions: { value: '' },
        },
    }] }] },
});
const metadata = (data = liveShape()) => vi.fn(async () => Response.json(data));

describe('approved Commons recordings', () => {
    it('finds a reviewed recording by composer, performer or localized aliases, never unrelated search results', () => {
        for (const query of ['Mozart allegro', 'chamber ORCHESTRA', '小夜曲', 'モーツァルト', '모차르트']) {
            expect(searchApprovedCommonsRecordings(query)[0]?.performer).toBe('Advent Chamber Orchestra');
        }
        for (const query of ['', '    ', '!!!', 'Mozart remix', 'unknown']) expect(searchApprovedCommonsRecordings(query)).toEqual([]);
    });

    it('resolves only the reviewed revision with mandatory performer credit and license links', async () => {
        const request = metadata();
        const result = await createCommonsRecordingResolver(request)('3536953');
        expect(result).toMatchObject({ audioUrl, recording: {
            performer: 'Advent Chamber Orchestra', composer: 'Wolfgang Amadeus Mozart', license: 'CC BY-SA 2.0',
        } });
        expect(result?.recording.credit).toContain('Roxanna Pavel Goldstein');
        const call = request.mock.calls[0] as unknown as [URL, RequestInit];
        expect(call[0].origin).toBe('https://commons.wikimedia.org');
        expect(call[0].searchParams.get('origin')).toBe('*');
        expect(call[1]).toMatchObject({ credentials: 'omit', redirect: 'error' });
    });

    it('uses the second recording’s own attribution, file revision and license', async () => {
        const [track] = searchApprovedCommonsRecordings('柴可夫斯基');
        expect(track).toMatchObject({ id: '54206371', performer: 'Grégor Monlun', license: 'CC BY 3.0' });
        expect(track.credit).toContain('Cynthia Wong');
        const fixture = liveShape();
        const [page] = fixture.query.pages;
        page.pageid = 54206371;
        Object.assign(page.imageinfo[0], {
            sha1: '6b4e19928f6294c03738185703cfb8af5f92a553',
            url: 'https://upload.wikimedia.org/wikipedia/commons/7/7f/Serenade_Melancolique_-_Tchaikovsky.ogg',
        });
        const resolveWrongLicense = createCommonsRecordingResolver(metadata(fixture));
        expect(await resolveWrongLicense(track.id)).toBeNull();
        page.imageinfo[0].extmetadata.LicenseUrl.value = 'https://creativecommons.org/licenses/by/3.0';
        expect(await createCommonsRecordingResolver(metadata(fixture))(track.id)).toMatchObject({ recording: track });
    });

    it('rejects unapproved recording IDs without a request', async () => {
        const request = metadata();
        expect(await createCommonsRecordingResolver(request)('999')).toBeNull();
        expect(request).not.toHaveBeenCalled();
    });

    it.each([
        { sha1: 'new-file' },
        { url: 'https://upload.wikimedia.org.evil.test/file.ogg' },
        { url: 'https://upload.wikimedia.org/wikipedia/commons/a/ab/another.ogg' },
        { url: audioUrl.replace('https://', 'https://someone@') },
        { mime: 'text/html' },
        { extmetadata: { LicenseUrl: { value: 'https://creativecommons.org/licenses/by-sa/2.0' }, AttributionRequired: { value: 'true' }, Restrictions: { value: 'non-copyright restriction' } } },
        { extmetadata: { LicenseUrl: { value: 'https://creativecommons.org/licenses/by-sa/2.0' } } },
    ])('fails closed when live eligibility changes: %o', async patch => {
        const fixture = liveShape();
        Object.assign(fixture.query.pages[0].imageinfo[0], patch);
        expect(await createCommonsRecordingResolver(metadata(fixture))('3536953')).toBeNull();
    });

    it('honors throttling without making another request', async () => {
        const request = vi.fn(async () => new Response(null, { status: 429, headers: { 'retry-after': '60' } }));
        const resolve = createCommonsRecordingResolver(request);
        await expect(resolve('3536953')).rejects.toThrow('HTTP 429');
        await expect(resolve('3536953')).rejects.toThrow('rate limit');
        expect(request).toHaveBeenCalledTimes(1);
    });
});
