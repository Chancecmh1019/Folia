import { describe, expect, it } from 'vitest';
import { buildOfficialYouTubeVideo, readYouTubeVideoId } from '../../../src/services/onlineMusic/web/youtubeOfficialEmbed';
import { officialYouTubeCopy } from '../../../src/components/app/search/OfficialYouTubePlayerDialog';

const id = 'Ggaks-34Fuc';

describe('official YouTube player identity', () => {
    it.each([
        `https://music.youtube.com/watch?v=${id}&list=xyz`,
        `https://www.youtube.com/watch?v=${id}&t=20`,
        `https://youtu.be/${id}?si=xyz`,
    ])('keeps only the chosen recording from %s', url => {
        expect(readYouTubeVideoId(url)).toBe(id);
        const result = buildOfficialYouTubeVideo(id)!;
        expect(result.embed).toBe(`https://www.youtube-nocookie.com/embed/${id}?playsinline=1&controls=1`);
        expect(result.watch).toBe(`https://music.youtube.com/watch?v=${id}`);
        expect(result.embed).not.toMatch(/autoplay|list=|start=|si=/);
    });

    it.each([
        `http://youtube.com/watch?v=${id}`,
        `https://youtube.com.evil.test/watch?v=${id}`,
        `https://youtube.com@evil.test/watch?v=${id}`,
        `https://visitor@youtube.com/watch?v=${id}`,
        `https://youtube.com:8888/watch?v=${id}`,
        `https://www.youtube.com/watch?v=${id}&v=ZEjlls0-4Ag`,
        `https://youtu.be/${id}/extra`,
        `https://music.youtube.com/playlist?list=${id}`,
        `https://www.youtube.com/shorts/${id}`,
        `https://www.youtube.com/watch?v=${id}%3Fautoplay=1`,
        'javascript:alert(1)',
    ])('does not embed %s', url => expect(readYouTubeVideoId(url)).toBeNull());

    it('does not build an iframe from a malformed video ID', () => {
        expect(buildOfficialYouTubeVideo('abc?autoplay=1')).toBeNull();
    });

    it.each(['zh-TW', 'ja', 'ko'])('ships the same copy keys in %s', locale => {
        const copy = officialYouTubeCopy(locale);
        expect(Object.keys(copy).sort()).toEqual(Object.keys(officialYouTubeCopy('en')).sort());
        expect(copy.title).not.toBe(officialYouTubeCopy('en').title);
        expect(Object.values(copy).every(value => value.trim())).toBe(true);
    });
});
