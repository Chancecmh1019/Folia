import type { Locator, Page } from '@playwright/test';
import { expect, test } from './fixtures';

// test/component/bravaisSeamLooks.spec.ts
// 資訊條（縫）的材質（2026-10-09，設計稿 §5「縫的材質」），掛 bravaisKinds 探針（真實 BravaisStage）：
// - 實色模式的 8 個預設：根節點的 data-bravais-seam-style 與材質變數（主題紙色不寫變數），縫與邊緣標籤換背景；
//   文字色規則——印刷系固定墨色（白紙 #141414 / 黑紙 #f3f1ec，縫裡的主題變數一併換掉），其餘沿用主題主色；
//   三套主題下每個預設的正文對比度 ≥ 4.5；
// - 與疊色 / 熄燈兩層共存：預設只換紙與墨，::before / ::after 照舊（疊色 e、熄燈 60%）；
// - 「始終透明」：縫是半透明的紗（不畫實色紙）、預設不生效（不寫材質變數，值保留），按窗處理（不染、熄燈只壓內容）；
//   實色牆下 stage 報「不遮擋」，牆後畫面的歌詞 / 模糊只在透著時報 true，模糊時紗更淡；牆的透光檔不影響預設。

const stage = (page: Page) => page.locator('[data-library-stage="bravais"]');
const seam = (page: Page) => page.locator('.bravais-seam');
const settled = (page: Page) => expect(stage(page)).not.toHaveAttribute('data-bravais-settling', /.*/, { timeout: 10_000 });

type SeamStyle = 'paper' | 'white' | 'black' | 'frost' | 'dots' | 'hatch' | 'contour' | 'check';
const STYLES: SeamStyle[] = ['paper', 'white', 'black', 'frost', 'dots', 'hatch', 'contour', 'check'];
type KindsProps = {
    theme?: 'midnight' | 'daylight' | 'vivid';
    look?: 'solid' | 'partial' | 'clear';
    lights?: 'on' | 'off';
    tint?: 'on' | 'off';
    seam?: SeamStyle;
    clearSeam?: 'on' | 'off';
    lyrics?: 'on' | 'off';
    blur?: 'on' | 'off';
    current?: string;
};
/** 探針三套主題的底色（與 BravaisKindsProbe 的 THEMES 一致）。 */
const THEME_BG: Record<NonNullable<KindsProps['theme']>, [number, number, number]> = {
    midnight: [0x09, 0x09, 0x0b],
    daylight: [0xf5, 0xf5, 0xf4],
    vivid: [0x0b, 0x0a, 0x0c],
};

const mountKinds = async (mount: (story: string, props?: Record<string, unknown>) => Promise<unknown>, page: Page, props: KindsProps = {}) => {
    await mount('bravaisKinds', { current: 'none', ...props });
    await expect.poll(() => page.evaluate(() => window.__bravaisKindsProbe?.ready() ?? false), { timeout: 30_000 }).toBe(true);
    await settled(page);
    await page.mouse.move(2, 600);
};

/** color(srgb r g b / a) 或 rgb(a)() → [r, g, b, a]（0–1）。 */
const channels = (color: string): number[] => {
    const numbers = (color.match(/[\d.]+/g) ?? []).map(Number);
    if (color.startsWith('color(')) return [numbers[0], numbers[1], numbers[2], numbers[3] ?? 1];
    return [numbers[0] / 255, numbers[1] / 255, numbers[2] / 255, numbers[3] ?? 1];
};
const linear = (value: number) => (value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
const relativeLuminance = ([r, g, b]: number[]) => 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
/** 把帶 alpha 的顏色壓到給定底色上。 */
const over = (color: number[], base: number[]) => {
    const alpha = color[3] ?? 1;
    return [0, 1, 2].map(index => color[index] * alpha + base[index] * (1 - alpha));
};
const contrast = (a: number[], b: number[]) => {
    const [high, low] = [relativeLuminance(a), relativeLuminance(b)].sort((x, y) => y - x);
    return (high + 0.05) / (low + 0.05);
};

const computed = (locator: Locator, ...properties: string[]) => locator.evaluate((node, names) => {
    const style = getComputedStyle(node);
    return Object.fromEntries(names.map(name => [name, style.getPropertyValue(name)]));
}, properties);
const pseudo = (locator: Locator, element: '::before' | '::after') => locator.evaluate((node, which) => {
    const style = getComputedStyle(node, which);
    return { opacity: Number(style.opacity), background: style.backgroundColor };
}, element);
const setWallLook = (page: Page, patch: Record<string, unknown>) => page.evaluate(async (next) => {
    const path = '/src/stores/useLibraryWallLookStore.ts';
    const module = await import(/* @vite-ignore */ path) as { useLibraryWallLookStore: { setState: (value: Record<string, unknown>) => void } };
    module.useLibraryWallLookStore.setState(next);
}, patch);
const reports = (page: Page) => page.evaluate(() => window.__bravaisKindsProbe!.reports());

test.describe('[bravais-only] info strip looks', () => {
    test('every preset paints the strip and the edge label, with theme ink or fixed print ink', async ({ mount, page }) => {
        await mountKinds(mount, page, { theme: 'midnight' });
        await expect(stage(page)).toHaveAttribute('data-bravais-seam-style', 'paper');
        // 主題紙色：不寫材質變數，背景就是主題紙色（不透明、沒有圖案）。
        expect(await stage(page).evaluate(node => node.style.getPropertyValue('--bravais-seam-surface'))).toBe('');
        const paper = await computed(seam(page), 'background-image', 'background-color', 'color');
        expect(paper['background-image']).toBe('none');
        expect(channels(paper['background-color'])[3]).toBe(1);
        expect(paper.color).toBe('rgb(244, 244, 245)');

        for (const style of STYLES.filter(value => value !== 'paper')) {
            await setWallLook(page, { seamStyle: style });
            await expect(stage(page)).toHaveAttribute('data-bravais-seam-style', style);
            const look = await computed(seam(page), 'background-image', 'color', '--text-primary', '--text-accent');
            // 白 / 黑印刷與磨砂、四種圖案都有圖案層（細線、紙紋、漸變）。
            expect(look['background-image'], style).not.toBe('none');
            if (style === 'white') {
                expect(look.color).toBe('rgb(20, 20, 20)');
                expect(look['--text-accent'].trim()).toBe('#141414');
            } else if (style === 'black') {
                expect(look.color).toBe('rgb(243, 241, 236)');
                expect(look['--text-accent'].trim()).toBe('#f3f1ec');
            } else {
                expect(look.color, style).toBe('rgb(244, 244, 245)');
            }
        }
        // 邊緣標籤同一種材質。
        expect(await page.locator('.bravais-seam-tab').evaluate(node => getComputedStyle(node).backgroundImage)).not.toBe('none');
    });

    for (const theme of ['midnight', 'daylight', 'vivid'] as const) {
        test(`every preset keeps the strip's text readable in the ${theme} theme`, async ({ mount, page }) => {
            await mountKinds(mount, page, { theme });
            for (const style of STYLES) {
                await setWallLook(page, { seamStyle: style });
                await expect(stage(page)).toHaveAttribute('data-bravais-seam-style', style);
                const look = await computed(seam(page), 'background-color', 'color');
                const paper = over(channels(look['background-color']), THEME_BG[theme].map(value => value / 255));
                const ink = channels(look.color);
                expect(contrast(ink, paper), `${theme} ${style}`).toBeGreaterThanOrEqual(4.5);
            }
        });
    }

    test('the presets keep the tint and lights-out layers on top', async ({ mount, page }) => {
        await mountKinds(mount, page, { seam: 'white', tint: 'on' });
        await expect(stage(page)).toHaveAttribute('data-bravais-seam-style', 'white');
        // 疊色照舊：內容之上 0.35，紙上補齊到 e（0.5）。
        await expect.poll(async () => (await pseudo(seam(page), '::after')).opacity).toBeCloseTo(0.35, 2);
        expect((await pseudo(seam(page), '::before')).opacity).toBeCloseTo(1 - 0.5 / 0.65, 2);

        await setWallLook(page, { seamStyle: 'dots' });
        await page.evaluate(async () => {
            const path = '/src/stores/useLatticeSettingsStore.ts';
            const module = await import(/* @vite-ignore */ path) as { useLatticeSettingsStore: { setState: (value: Record<string, unknown>) => void } };
            module.useLatticeSettingsStore.setState({ latticeLightsOn: false });
        });
        // 熄燈：整條壓 60% 黑，疊色歸零。
        await expect.poll(async () => (await pseudo(seam(page), '::after')).opacity).toBeCloseTo(0.6, 2);
        expect((await pseudo(seam(page), '::after')).background).toBe('rgb(0, 0, 0)');
        expect((await pseudo(seam(page), '::before')).opacity).toBe(0);
    });

    test('the wall transparency does not change a preset; theme paper keeps its see-through veil', async ({ mount, page }) => {
        await mountKinds(mount, page, { look: 'clear', seam: 'black' });
        await expect(stage(page)).toHaveAttribute('data-bravais-look', 'clear');
        expect(channels((await computed(seam(page), 'background-color'))['background-color'])[3]).toBe(1);
        await setWallLook(page, { seamStyle: 'paper' });
        await expect(stage(page)).toHaveAttribute('data-bravais-seam-style', 'paper');
        // 主題紙色在透光檔下是現狀的 80% 半透明紙。
        expect(channels((await computed(seam(page), 'background-color'))['background-color'])[3]).toBeCloseTo(0.8, 2);
    });

    test('a clear strip shows the player through a veil, overrides the preset and stops the solid wall occluding', async ({ mount, page }) => {
        await mountKinds(mount, page, { seam: 'white', clearSeam: 'on', tint: 'on', lyrics: 'on', blur: 'off' });
        await expect(stage(page)).toHaveClass(/\bhas-clear-seam\b/);
        await expect(stage(page)).toHaveClass(/\bis-backdrop-open\b/);
        await expect(stage(page)).toHaveAttribute('data-bravais-look', 'solid');
        await expect(stage(page)).toHaveAttribute('data-bravais-seam-style', 'clear');
        // 互斥：預設不寫材質變數、文字仍是主題主色。
        expect(await stage(page).evaluate(node => node.style.getPropertyValue('--bravais-seam-surface'))).toBe('');
        const veil = await computed(seam(page), 'background-color', 'color');
        expect(channels(veil['background-color'])[3]).toBeCloseTo(0.64, 2);
        expect(veil.color).toBe('rgb(244, 244, 245)');
        // 根節點不畫牆面（塊底板鋪牆），縫的開口下面透出去。
        expect(await stage(page).evaluate(node => getComputedStyle(node).backgroundColor)).toBe('rgba(0, 0, 0, 0)');
        await expect(page.locator('.bravais-block-plate').first()).toBeAttached();
        // 按窗處理：不染。
        await expect.poll(async () => (await pseudo(seam(page), '::after')).opacity).toBe(0);
        expect((await pseudo(seam(page), '::before')).opacity).toBe(0);

        // 實色牆 + 透明縫：報不遮擋；歌詞照設定報，模糊沒開。
        await expect.poll(() => reports(page)).toEqual({ occludes: false, backdrop: { lyrics: true, blur: false } });

        // 開模糊：報 blur，紗更淡（50%）。
        await setWallLook(page, { backdropBlur: true });
        await expect(stage(page)).toHaveClass(/\bhas-backdrop-blur\b/);
        await expect.poll(async () => channels((await computed(seam(page), 'background-color'))['background-color'])[3]).toBeCloseTo(0.5, 2);
        await expect.poll(() => reports(page)).toEqual({ occludes: false, backdrop: { lyrics: true, blur: true } });

        // 關掉透明：實色牆重新完全遮擋，牆後畫面的開關不再報 true，預設回來。
        await setWallLook(page, { seamClear: false });
        await expect(stage(page)).toHaveAttribute('data-bravais-seam-style', 'white');
        await expect(stage(page)).not.toHaveClass(/\bis-backdrop-open\b/);
        await expect.poll(() => reports(page)).toEqual({ occludes: true, backdrop: { lyrics: false, blur: false } });
        expect((await computed(seam(page), 'color')).color).toBe('rgb(20, 20, 20)');
        await expect(page.locator('.bravais-block-plate')).toHaveCount(0);
    });

    test('a clear strip only fades its content when the lights go out', async ({ mount, page }) => {
        await mountKinds(mount, page, { clearSeam: 'on', lights: 'off', theme: 'daylight' });
        await expect(stage(page)).toHaveClass(/\bis-lights-out\b/);
        await expect.poll(() => seam(page).locator('.bravais-seam-body').evaluate(node => Number(getComputedStyle(node).opacity))).toBeCloseTo(0.4, 2);
        expect((await pseudo(seam(page), '::after')).opacity).toBe(0);
    });
});
