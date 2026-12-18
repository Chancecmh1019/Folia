import { describe, expect, it } from 'vitest';
import { buildSoundCloudPublicWidget } from '../../../src/services/onlineMusic/web/soundCloudOfficialWidget';
import { officialSoundCloudCopy } from '../../../src/components/app/search/OfficialSoundCloudWidgetDialog';

describe('SoundCloud public widget policy', () => {
    it('uses only the canonical public track URL in the official, non-autoplay widget', () => {
        const player = buildSoundCloudPublicWidget('https://soundcloud.com/forss/flickermood?utm_source=widget')!;
        expect(player.watch).toBe('https://soundcloud.com/forss/flickermood');
        const embed = new URL(player.embed);
        expect(embed.origin + embed.pathname).toBe('https://w.soundcloud.com/player/');
        expect([...embed.searchParams]).toEqual([['url', player.watch], ['auto_play', 'false']]);
    });
    it.each([
        'https://soundcloud.com.evil.test/forss/flickermood',
        'http://soundcloud.com/forss/flickermood',
        'https://visitor@soundcloud.com/forss/flickermood',
        'https://soundcloud.com:8888/forss/flickermood',
        'https://soundcloud.com/forss/sets/flickermood',
        'https://soundcloud.com/forss/flickermood/s-abcdef',
        'https://soundcloud.com/forss/flickermood?secret_token=s-abcdef',
        'https://soundcloud.com/search/sounds',
        'https://on.soundcloud.com/flickermood',
    ])('does not embed %s', url => expect(buildSoundCloudPublicWidget(url)).toBeNull());
    it.each(['zh-TW', 'ja', 'ko'])('preserves the same nonempty copy keys in %s', locale => {
        const copy = officialSoundCloudCopy(locale);
        expect(Object.keys(copy).sort()).toEqual(Object.keys(officialSoundCloudCopy('en')).sort());
        expect(copy.title).not.toBe(officialSoundCloudCopy('en').title);
        expect(Object.values(copy).every(value => value.trim())).toBe(true);
    });
});
