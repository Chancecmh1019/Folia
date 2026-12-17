import { describe, expect, it } from 'vitest';
import { parseReadme } from '@/mods/market/readmeMarkdown';
import { localizeMarketText, traditionalMarketReadme, traditionalMarketText } from '@/mods/market/traditionalMarketText';
import zhTW from 'virtual:folia-locale-zh-TW';

describe('Traditional Chinese mod store', () => {
    it('converts visible vocabulary without altering URLs, inline code or Japanese words', () => {
        expect(localizeMarketText('音乐软件与权限 https://example.test/音乐 `文件` 取り扱い', 'zh-TW'))
            .toBe('音樂軟體與權限 https://example.test/音乐 `文件` 取り扱い');
        expect(localizeMarketText('音乐软件', 'en')).toBe('音乐软件');
        expect(traditionalMarketText('音乐软件')).toBe(traditionalMarketText('音樂軟體'));
    });

    it('localizes README prose and label spans but not destinations, code or source', () => {
        const raw = parseReadme('## 安装音乐模组\n\n[说明](https://example.test/音乐) `上传文件`\n\n```\n开启设置\n```', { base: null, imageOrigin: null });
        const before = JSON.stringify(raw);
        const converted = traditionalMarketReadme(raw);
        expect(converted[0]).toMatchObject({ type: 'heading', children: [{ text: '安裝音樂模組' }] });
        expect(converted[1]).toMatchObject({ type: 'paragraph', children: [
            { type: 'link', href: 'https://example.test/%E9%9F%B3%E4%B9%90', children: [{ text: '說明' }] },
            { type: 'text', text: ' ' },
            { type: 'code', text: '上传文件' },
        ] });
        expect(converted[2]).toBe(raw[2]);
        expect(JSON.stringify(raw)).toBe(before);
    });

    it('keeps detailed permission and external download guidance', () => {
        expect(zhTW.mods.market).toBe('模組商店');
        expect(zhTW.mods.view.releaseNote).toContain('{{tag}}，{{size}}');
        expect(zhTW.mods.view.releaseNote).toContain('安裝後不會直接啟用');
        expect(zhTW.mods.view.hasMain).toContain('完整權限');
    });
});
