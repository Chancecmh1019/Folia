import type { Locator, Page } from '@playwright/test';
import { expect, test } from './fixtures';

// test/component/bravaisTileKinds.spec.ts
// bravais 磁貼的種類區分（設計稿 §7.7），掛 bravaisKinds 探針（真實 BravaisStage + 歌曲 / 專輯 / 歌單 / 歌手 / 特殊卡混排、
// 合成封面）：
// - 集合（專輯、歌單、資料夾、每日推薦）右下邊緣露出兩層錯開的疊頁邊（內容層自己的 box-shadow，落在 8px 的磁貼間距裡、
//   不佔內容面積、不壓到鄰居），曲目數並進型別標籤（「Album · 12」，未知時只寫種類；特殊集合的強調色標籤同樣帶數字），
//   標籤與標題在普通海報的位置；副標題不再重複曲目數，可訪問名裡還有；歌曲與私人 FM 沒有疊頁邊；
//   懸停與鍵盤焦點時頁邊收回卡片下面；設定「集合疊頁邊」關掉時不畫；
// - 歌手是雙色調人像：亮端取自頭像（同源封面取得到），沒有頭像 / 頭像載入不出來時回退到主題強調色；懸停、鍵盤焦點、
//   正在播放時恢復原色；名字放大、不顯示副標題；
// - 與狀態疊加：疊色在雙色調之上，熄燈層在最上面；疊色與熄燈同樣作用到疊頁邊（混進頁邊的顏色）與縫（資訊條），
//   懸停 / 聚焦 / 正在播放的豁免照舊；全透明檔頁邊與標題一起壓到 0.28、歌手不做雙色調；疊頁邊與雙色調都在翻牌轉的內容層上。
const stage = (page: Page) => page.locator('[data-library-stage="bravais"]');
const settled = (page: Page) => expect(stage(page)).not.toHaveAttribute('data-bravais-settling', /.*/, { timeout: 10_000 });

type KindsProps = {
    theme?: 'midnight' | 'daylight' | 'vivid';
    look?: 'solid' | 'partial' | 'clear';
    lights?: 'on' | 'off';
    tint?: 'on' | 'off';
    edges?: 'on' | 'off';
    current?: string;
    mix?: 'mixed' | 'artists';
    extraArtistCover?: string;
};

/** 跨源、不帶 CORS 頭的頭像：圖片照常顯示，但讀不了畫素。 */
const CORS_BLOCKED_COVER = 'http://kinds-cors.localhost:4196/portrait.png';
/** 2×2 的紅色 PNG。 */
const RED_PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAE0lEQVR4nGP4z8DwnwGM/zMwAAAf7gP9NRsAMwAAAABJRU5ErkJggg==', 'base64');

const mountKinds = async (mount: (story: string, props?: Record<string, unknown>) => Promise<unknown>, page: Page, props: KindsProps = {}) => {
    await mount('bravaisKinds', props);
    await expect.poll(() => page.evaluate(() => window.__bravaisKindsProbe?.ready() ?? false), { timeout: 30_000 }).toBe(true);
    await settled(page);
    await page.mouse.move(2, 600);
};

/** 一張此刻完整在視口裡、沒被縫擋住的磁貼（按選擇器挑），返回它的 slot。 */
const visibleSlot = (page: Page, selector: string) => page.evaluate((query) => {
    const seamRect = document.querySelector('[data-bravais-seam]')?.getBoundingClientRect();
    const fits = (rect: DOMRect) => rect.left > 8 && rect.top > 8
        && rect.right < window.innerWidth - 8 && rect.bottom < window.innerHeight - 8
        && (!seamRect || seamRect.width < 1 || rect.right < seamRect.left - 4 || rect.left > seamRect.right + 4);
    const tile = [...document.querySelectorAll<HTMLElement>(query)].find(element => fits(element.getBoundingClientRect()));
    return tile?.dataset.bravaisSlot ?? null;
}, selector);

const tileAt = (page: Page, slot: string) => page.locator(`.bravais-tile[data-bravais-slot="${slot}"]`);
const card = (page: Page, key: string) => page.locator(`.bravais-tile[data-library-card="${key}"]`).first();
const style = (locator: Locator, property: string, pseudo?: string) => locator.evaluate(
    (node, [name, element]) => getComputedStyle(node, element || null).getPropertyValue(name),
    [property, pseudo ?? ''] as const,
);
/** 在內容層裡的 left（標籤與文字塊都是內容層的絕對定位子元素）。 */
const leftWithinFace = (locator: Locator) => locator.evaluate(node => Math.round(Number.parseFloat(getComputedStyle(node).left)));
const duoOpacity = (locator: Locator) => locator.locator('.bravais-tile-duo').evaluate(node => Number(getComputedStyle(node).opacity));

type Shadow = { color: string; x: number; y: number; blur: number; spread: number };
/** 計算後的 box-shadow 拆成一條條（括號裡的逗號不拆）。 */
const shadowsOf = (locator: Locator) => locator.evaluate((node): Shadow[] => {
    const text = getComputedStyle(node).boxShadow;
    if (text === 'none') return [];
    const parts: string[] = [];
    let depth = 0;
    let current = '';
    for (const character of text) {
        if (character === '(') depth += 1;
        if (character === ')') depth -= 1;
        if (character === ',' && depth === 0) {
            parts.push(current.trim());
            current = '';
        } else current += character;
    }
    if (current.trim()) parts.push(current.trim());
    return parts.map((part) => {
        // 過渡途中的顏色序列化成 oklab(…)，落定後是 color(srgb …) / rgba(…)：任何顏色函式都認。
        const color = /^[a-z-]+\([^)]*\)/.exec(part)?.[0] ?? '';
        const [x, y, blur, spread] = part.slice(color.length).trim().split(/\s+/).map(value => Number.parseFloat(value));
        return { color, x, y, blur, spread };
    });
});
/** 疊頁邊：向右下錯開、不模糊的那幾條（近的一層 3px、遠的一層 6px，各帶一道外擴 1px 的髮絲線）。 */
const stackEdgesOf = async (face: Locator) => (await shadowsOf(face)).filter(shadow => shadow.blur === 0 && (shadow.x !== 0 || shadow.y !== 0));
/** 疊頁邊那四條（不論偏移是不是 0）：聚焦環三條之後、抬升投影之前。 */
const stackSlotsOf = async (face: Locator) => (await shadowsOf(face)).slice(3, 7);
/** color(srgb r g b / a) 或 rgb(a)() → [r, g, b, a]（0–1）。 */
const channels = (color: string): number[] => {
    const numbers = (color.match(/[\d.]+/g) ?? []).map(Number);
    if (color.startsWith('color(')) return [numbers[0], numbers[1], numbers[2], numbers[3] ?? 1];
    return [numbers[0] / 255, numbers[1] / 255, numbers[2] / 255, numbers[3] ?? 1];
};
const luminance = (color: string) => {
    const [r, g, b] = channels(color);
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
/** 疊頁邊近的那一層（第 4 條陰影）的顏色。 */
const nearPageColor = async (face: Locator) => (await stackSlotsOf(face))[0]?.color ?? '';
/** 等顏色過渡放完（途中是 oklab，落定後是 srgb）再讀。 */
const settledNearPageColor = async (face: Locator) => {
    await expect.poll(() => nearPageColor(face)).toMatch(/^(color\(srgb|rgba?\()/);
    return nearPageColor(face);
};
const setStore = (page: Page, path: string, name: string, patch: Record<string, unknown>) => page.evaluate(async ([modulePath, storeName, next]) => {
    const module = await import(/* @vite-ignore */ modulePath) as Record<string, { setState: (value: Record<string, unknown>) => void }>;
    module[storeName].setState(next);
}, [path, name, patch] as const);
const setLattice = (page: Page, patch: Record<string, unknown>) => setStore(page, '/src/stores/useLatticeSettingsStore.ts', 'useLatticeSettingsStore', patch);
const setWallLook = (page: Page, patch: Record<string, unknown>) => setStore(page, '/src/stores/useLibraryWallLookStore.ts', 'useLibraryWallLookStore', patch);
const seam = (page: Page) => page.locator('.bravais-seam');
const pseudo = (locator: Locator, element: '::before' | '::after') => locator.evaluate((node, which) => {
    const style = getComputedStyle(node, which);
    return { opacity: Number(style.opacity), background: style.backgroundColor, image: style.backgroundImage };
}, element);

test.describe('[bravais-only] tile kinds', () => {
    test('collections show stacked page edges outside the poster and the track count in the type label', async ({ mount, page }) => {
        await mountKinds(mount, page);
        await expect(stage(page)).toHaveClass(/\bhas-stack-edges\b/);
        await expect(page.locator('.bravais-tile-spine')).toHaveCount(0);
        const album = card(page, 'card:album:a0');
        await expect(album).toHaveAttribute('data-bravais-form', 'stack');
        const face = album.locator('.bravais-tile-face');
        await expect(face).toHaveClass(/\bis-stack\b/);
        // 兩層頁邊：近的一層錯開 3px、遠的一層 6px，各帶一道外擴 1px 的髮絲線；最遠到 7px，小於 8px 的磁貼間距。
        const edges = await stackEdgesOf(face);
        expect(edges.map(edge => [edge.x, edge.y, edge.spread])).toEqual([[3, 3, 0], [3, 3, 1], [6, 6, 0], [6, 6, 1]]);
        expect(Math.max(...edges.map(edge => edge.x + edge.spread))).toBe(7);
        // 不越界到鄰居：右邊緊挨著的那張磁貼離這張 8px（世界座標），頁邊只佔 7px。
        const gapToRight = await album.evaluate((frame) => {
            const at = (element: Element) => {
                const inline = (element as HTMLElement).style;
                const match = /translate3d\(([-\d.]+)px, ([-\d.]+)px/.exec(inline.transform)!;
                return { x: Number(match[1]), y: Number(match[2]), width: Number.parseFloat(inline.width), height: Number.parseFloat(inline.height) };
            };
            const self = at(frame);
            const others = [...frame.parentElement!.querySelectorAll(':scope > .bravais-tile')].filter(other => other !== frame).map(at);
            const right = others.filter(other => other.x >= self.x + self.width && other.y < self.y + self.height && other.y + other.height > self.y);
            return Math.min(...right.map(other => other.x - (self.x + self.width)));
        });
        expect(gapToRight).toBe(8);
        // 不佔內容面積：內容層與外框同大，標籤、標題在普通海報的位置。
        const sizes = await album.evaluate(frame => [frame.getBoundingClientRect().width, frame.querySelector('.bravais-tile-face')!.getBoundingClientRect().width]);
        expect(sizes[1]).toBeCloseTo(sizes[0], 1);
        expect(await leftWithinFace(album.locator('.lattice-poster-badge'))).toBe(14);
        expect(await leftWithinFace(album.locator('.lattice-poster-copy'))).toBe(17);
        // 翻牌只轉內容層：頁邊是內容層自己畫的，外框沒有陰影。
        expect(await album.evaluate(frame => getComputedStyle(frame).boxShadow)).toBe('none');

        // 曲目數並進型別標籤；副標題不再重複曲目數，可訪問名裡還有。
        await expect(album.locator('.lattice-poster-badge')).toHaveText('Album · 12');
        await expect(album.locator('.lattice-poster-copy small')).toHaveText('YOASOBI · 2021');
        await expect(album.locator('article')).toHaveAttribute('aria-label', 'THE BOOK · YOASOBI · 2021 · 12 tracks');
        await expect(card(page, 'card:playlist:p0').locator('.lattice-poster-badge')).toHaveText('Playlist · 48');
        await expect(card(page, 'card:folder:folder-Music').locator('.lattice-poster-badge')).toHaveText('Folder · 42');
        await expect(card(page, 'card:daily_recommendations:daily_recommendations').locator('.lattice-poster-badge')).toHaveText('Radio · 30');
        // 曲目數未知：照樣是集合（有頁邊），標籤只寫種類。
        const unknown = card(page, 'card:playlist:p-unknown');
        if (await unknown.count()) {
            await expect(unknown).toHaveAttribute('data-bravais-form', 'stack');
            await expect(unknown.locator('.lattice-poster-badge')).toHaveText('Playlist');
        }

        // 歌曲、私人 FM（直接播放的電臺流）：滿版海報，沒有頁邊，標籤只寫種類。
        const track = page.locator('.bravais-tile[data-library-entry="kinds-track-0"]').first();
        await expect(track).not.toHaveAttribute('data-bravais-form', /.*/);
        expect(await stackEdgesOf(track.locator('.bravais-tile-face'))).toEqual([]);
        expect(await leftWithinFace(track.locator('.lattice-poster-badge'))).toBe(14);
        const fm = card(page, 'card:radio:personal_fm');
        await expect(fm).not.toHaveAttribute('data-bravais-form', /.*/);
        expect(await stackEdgesOf(fm.locator('.bravais-tile-face'))).toEqual([]);
        await expect(fm.locator('.lattice-poster-badge')).toHaveText('Radio');

        // 特殊集合的強調色標籤同樣帶數字、在普通位置。
        const liked = card(page, 'card:playlist:liked');
        await expect(liked.locator('.lattice-poster-badge')).toHaveClass(/\bis-special\b/);
        await expect(liked.locator('.lattice-poster-badge')).toHaveText('Playlist · 321');
        expect(await leftWithinFace(liked.locator('.lattice-poster-badge'))).toBe(14);
        expect((await stackEdgesOf(liked.locator('.bravais-tile-face'))).length).toBe(4);
    });

    test('hover and keyboard focus fold the page edges under the lifted card', async ({ mount, page }) => {
        await mountKinds(mount, page, { current: 'none' });
        const slot = await visibleSlot(page, '.bravais-tile[data-bravais-form="stack"]');
        expect(slot).not.toBeNull();
        const tile = tileAt(page, slot!);
        const face = tile.locator('.bravais-tile-face');
        expect((await stackEdgesOf(face)).length).toBe(4);
        await face.hover();
        // 抬起時頁邊收回卡片下面（偏移歸零），不伸進鄰居；條目數不變，陰影能補間。
        await expect.poll(async () => (await stackSlotsOf(face)).every(edge => edge.x === 0 && edge.y === 0)).toBe(true);
        expect(await stackSlotsOf(face)).toHaveLength(4);
        await page.mouse.move(2, 600);
        await expect.poll(async () => (await stackEdgesOf(face)).length).toBe(4);

        // 鍵盤焦點：同樣收起，聚焦環外不露頁邊。方向鍵走到第一張集合為止。
        await page.locator('.bravais-field').focus();
        await page.keyboard.press('ArrowRight');
        const focused = page.locator('.bravais-tile[data-bravais-focused]');
        await expect(focused).toHaveCount(1);
        for (let step = 0; step < 24 && (await focused.getAttribute('data-bravais-form')) !== 'stack'; step += 1) {
            await page.keyboard.press(step % 6 === 5 ? 'ArrowDown' : 'ArrowRight');
        }
        await expect(focused).toHaveAttribute('data-bravais-form', 'stack');
        await expect.poll(async () => (await stackEdgesOf(focused.locator('.bravais-tile-face'))).length).toBe(0);
    });

    test('the stack edges setting removes the page edges and keeps the count in the label', async ({ mount, page }) => {
        await mountKinds(mount, page, { edges: 'off' });
        await expect(stage(page)).not.toHaveClass(/\bhas-stack-edges\b/);
        const album = card(page, 'card:album:a0');
        // 關掉時集合就是普通海報：沒有頁邊，標籤照樣帶曲目數。
        await expect(album).toHaveAttribute('data-bravais-form', 'stack');
        expect(await stackEdgesOf(album.locator('.bravais-tile-face'))).toEqual([]);
        await expect(album.locator('.lattice-poster-badge')).toHaveText('Album · 12');
        // 設定是活的：開啟後不用重掛就畫出來。
        await setWallLook(page, { collectionStackEdges: true });
        await expect(stage(page)).toHaveClass(/\bhas-stack-edges\b/);
        await expect.poll(async () => (await stackEdgesOf(album.locator('.bravais-tile-face'))).length).toBe(4);
    });

    test('artists are duotone portraits that take their light from the photo and fall back to the accent', async ({ mount, page }) => {
        // Playwright 給攔截的跨源應答自動補 CORS 頭；明確寫一個別的來源，匿名請求就讀不了畫素（普通 <img> 照常顯示）。
        await page.route('http://kinds-cors.localhost:4196/**', route => route.fulfill({
            contentType: 'image/png',
            headers: { 'access-control-allow-origin': 'http://elsewhere.invalid' },
            body: RED_PNG,
        }));
        await mountKinds(mount, page, { theme: 'vivid', mix: 'artists', current: 'none', extraArtistCover: CORS_BLOCKED_COVER });
        const artist = card(page, 'card:artist:r0');
        await expect(artist).toHaveAttribute('data-bravais-form', 'portrait');
        const duo = artist.locator('.bravais-tile-face > .bravais-tile-duo');
        await expect(duo).toHaveCount(1);
        // 取色是非同步的：先畫回退色，取到後寫上 --bravais-duo-light（同源封面取得到）。
        await expect(duo).toHaveAttribute('data-bravais-tone', 'photo');
        expect(await duo.evaluate(node => (node as HTMLElement).style.getPropertyValue('--bravais-duo-light'))).toMatch(/^hsl\(\d+ 62% 66%\)$/);
        expect(await style(duo.locator('i'), 'mix-blend-mode')).toBe('multiply');
        expect(await style(duo, 'mix-blend-mode', '::after')).toBe('lighten');
        expect(await duoOpacity(artist)).toBe(1);
        // 名字放大約 1.3 倍、不顯示副標題。
        expect(await style(artist.locator('.lattice-poster-copy small'), 'display')).toBe('none');
        const fontSize = Number.parseFloat(await style(artist.locator('.lattice-poster-copy strong'), 'font-size'));
        // 普通海報的標題字號 clamp(22px, 2vw, 36px)。
        const plain = await page.evaluate(() => Math.min(36, Math.max(22, window.innerWidth * 0.02)));
        expect(fontSize / plain).toBeCloseTo(1.3, 2);

        // 沒有頭像（人像層畫在程式生成的漸變上）：亮端回退到主題強調色（彩色主題的 #fd5c47）。
        const accent = 'rgb(253, 92, 71)';
        const fallback = card(page, 'card:artist:no-cover').locator('.bravais-tile-duo');
        await expect(fallback).toHaveAttribute('data-bravais-tone', 'fallback');
        await expect.poll(() => style(fallback, 'background-color')).toBe(accent);
        await expect.poll(() => style(duo, 'background-color')).not.toBe(accent);
        // 圖片能顯示、但跨源沒有 CORS 頭（讀不了畫素）：照樣是雙色調，亮端回退到強調色。
        const blocked = card(page, 'card:artist:extra-cover').locator('.bravais-tile-duo');
        await expect(blocked).toHaveAttribute('data-bravais-tone', 'fallback');
        await expect.poll(() => style(blocked, 'background-color')).toBe(accent);
        // 頭像地址本身載入不出來：不畫人像層（與任何壞封面一樣露出空卡底色），名字照樣放大。
        const broken = card(page, 'card:artist:broken-cover');
        await expect(broken).toHaveAttribute('data-bravais-form', 'portrait');
        await expect(broken.locator('.bravais-tile-duo')).toHaveCount(0);
    });

    test('hover, keyboard focus and the playing card bring the portrait back to its own colours', async ({ mount, page }) => {
        await mountKinds(mount, page, { mix: 'artists', current: 'card:artist:r1', tint: 'on' });
        // 正在播放：雙色調層淡出、不染色。
        const playing = page.locator('.bravais-tile[data-bravais-current]').first();
        await expect(playing).toHaveAttribute('data-library-card', 'card:artist:r1');
        await expect.poll(() => duoOpacity(playing)).toBe(0);
        await expect.poll(() => playing.locator('.lattice-poster-tint').evaluate(node => Number(getComputedStyle(node).opacity))).toBe(0);

        // 懸停：恢復原色，移開後回到雙色調。
        const slot = await visibleSlot(page, '.bravais-tile[data-bravais-form="portrait"]:not([data-bravais-current])');
        expect(slot).not.toBeNull();
        const hovered = tileAt(page, slot!);
        // 疊色畫在雙色調之上（雙色調是內容層的第一層、沒有 z-index；疊色 z 3）。
        await expect.poll(() => hovered.locator('.lattice-poster-tint').evaluate(node => Number(getComputedStyle(node).opacity))).toBeGreaterThan(0);
        expect(await hovered.locator('.bravais-tile-face').evaluate((face) => {
            const children = [...face.children];
            return children.indexOf(face.querySelector(':scope > .bravais-tile-duo')!) < children.indexOf(face.querySelector(':scope > .lattice-poster-tint')!);
        })).toBe(true);
        expect(await style(hovered.locator('.bravais-tile-duo'), 'z-index')).toBe('auto');
        await expect.poll(() => duoOpacity(hovered)).toBe(1);
        await hovered.locator('article').hover();
        await expect.poll(() => duoOpacity(hovered)).toBe(0);
        await page.mouse.move(2, 600);
        await expect.poll(() => duoOpacity(hovered)).toBe(1);

        // 鍵盤焦點（整面牆都是歌手，焦點落在哪張都是人像）。
        await page.locator('.bravais-field').focus();
        await page.keyboard.press('ArrowRight');
        const focused = page.locator('.bravais-tile[data-bravais-focused]');
        await expect(focused).toHaveCount(1);
        await expect(focused).toHaveAttribute('data-bravais-form', 'portrait');
        await expect.poll(() => duoOpacity(focused)).toBe(0);
    });

    test('lights out and the poster tint reach the page edges and keep their fixed order over the portrait', async ({ mount, page }) => {
        await mountKinds(mount, page, { tint: 'on', current: 'none' });
        const album = card(page, 'card:album:a0');
        const face = album.locator('.bravais-tile-face');
        const layers = await face.evaluate((node) => {
            const z = (selector: string) => getComputedStyle(node.querySelector(selector)!).zIndex;
            return { tint: z(':scope > .lattice-poster-tint'), lightsOut: z(':scope > .lattice-poster-lights-out'), badge: z(':scope > .lattice-poster-badge') };
        });
        expect(layers).toEqual({ tint: '3', lightsOut: '5', badge: 'auto' });
        // 疊色：海報裡的疊色層蓋不到畫在外側的頁邊，所以疊色混進了頁邊的顏色——關掉疊色，頁邊的顏色就變回去。
        const tinted = await settledNearPageColor(face);
        await setLattice(page, { latticePosterTintEnabled: false });
        await expect.poll(() => nearPageColor(face)).not.toBe(tinted);
        const plain = await settledNearPageColor(face);
        expect(plain).not.toBe(tinted);
        // 熄燈：頁邊與整張卡一起壓暗（82% 黑）。
        await setLattice(page, { latticeLightsOn: false });
        await expect(stage(page)).toHaveClass(/\bis-lights-out\b/);
        await expect.poll(async () => luminance(await settledNearPageColor(face))).toBeLessThan(luminance(plain) * 0.3);
        await expect.poll(() => album.locator('.lattice-poster-lights-out').evaluate(node => Number(getComputedStyle(node).opacity))).toBeCloseTo(0.82, 2);
        const artist = card(page, 'card:artist:r0');
        await expect.poll(() => artist.locator('.lattice-poster-lights-out').evaluate(node => Number(getComputedStyle(node).opacity))).toBeCloseTo(0.82, 2);
        // 雙色調在翻牌轉的內容層裡；疊頁邊是內容層自己的陰影。
        await expect(page.locator('.bravais-tile > .bravais-tile-face > .bravais-tile-duo').first()).toBeAttached();
        await expect(page.locator('.bravais-tile > :not(.bravais-tile-face) .bravais-tile-duo')).toHaveCount(0);
    });

    test('the playing collection keeps its page edges lit and untinted', async ({ mount, page }) => {
        await mountKinds(mount, page, { tint: 'on', lights: 'off', current: 'card:album:a0' });
        const playing = page.locator('.bravais-tile[data-bravais-current]').first();
        await expect(playing).toHaveAttribute('data-library-card', 'card:album:a0');
        const other = card(page, 'card:album:a1');
        const playingColor = await settledNearPageColor(playing.locator('.bravais-tile-face'));
        await expect.poll(async () => luminance(await settledNearPageColor(other.locator('.bravais-tile-face')))).toBeLessThan(luminance(playingColor) * 0.3);
        // 與熄燈關、疊色關時同一個顏色（正在播放的不熄、不染）。
        await setLattice(page, { latticeLightsOn: true, latticePosterTintEnabled: false });
        await expect.poll(() => nearPageColor(playing.locator('.bravais-tile-face'))).toBe(playingColor);
    });

    test('the clear look degrades: no duotone, page edges fade with the titles when the lights are out', async ({ mount, page }) => {
        await mountKinds(mount, page, { look: 'clear', lights: 'off', current: 'none' });
        await expect(stage(page)).toHaveAttribute('data-bravais-look', 'clear');
        const artist = card(page, 'card:artist:r0');
        await expect(artist).toHaveAttribute('data-bravais-see-through', 'true');
        await expect(artist).toHaveAttribute('data-bravais-form', 'portrait');
        await expect(artist.locator('.bravais-tile-duo')).toHaveCount(0);
        // 名字照樣放大、不顯示副標題。
        expect(await style(artist.locator('.lattice-poster-copy small'), 'display')).toBe('none');

        const album = card(page, 'card:album:a0');
        await expect(album.locator('.lattice-poster-badge')).toHaveText('Album · 12');
        // 熄燈：頁邊與標題、徽標同一條規則壓到 0.28（不往窗上塗黑）。
        await expect.poll(async () => channels(await settledNearPageColor(album.locator('.bravais-tile-face')))[3]).toBeCloseTo(0.28, 2);
        await expect.poll(() => album.locator('.lattice-poster-copy').evaluate(node => Number(getComputedStyle(node).opacity))).toBeCloseTo(0.28, 2);
    });

    test('the poster tint and lights out reach the info strip; hovering or focusing it lifts both', async ({ mount, page }) => {
        await mountKinds(mount, page, { tint: 'on', current: 'none' });
        // 疊色：紙被染滿 e（午夜主題 0.5），內容層上那一層封頂 0.35：::after 0.35，::before 補齊 1 − 0.5 / 0.65。
        await expect.poll(async () => (await pseudo(seam(page), '::after')).opacity).toBeCloseTo(0.35, 2);
        expect((await pseudo(seam(page), '::before')).opacity).toBeCloseTo(1 - 0.5 / 0.65, 2);
        expect((await pseudo(seam(page), '::after')).image).toContain('linear-gradient');
        // 懸停在縫上：整條亮起、不染。
        await seam(page).hover();
        await expect.poll(async () => (await pseudo(seam(page), '::after')).opacity).toBe(0);
        expect((await pseudo(seam(page), '::before')).opacity).toBe(0);
        await page.mouse.move(2, 600);
        await expect.poll(async () => (await pseudo(seam(page), '::after')).opacity).toBeCloseTo(0.35, 2);

        // 熄燈：疊色歸零，整條壓 60% 黑。
        await setLattice(page, { latticeLightsOn: false });
        await expect.poll(async () => (await pseudo(seam(page), '::after')).opacity).toBeCloseTo(0.6, 2);
        expect((await pseudo(seam(page), '::after')).background).toBe('rgb(0, 0, 0)');
        expect((await pseudo(seam(page), '::before')).opacity).toBe(0);
        // 縫裡有鍵盤焦點（:focus-visible）：豁免。
        await seam(page).locator('button').first().focus();
        await expect.poll(async () => (await pseudo(seam(page), '::after')).opacity).toBe(0);
    });

    // 日光主題下熄燈也是壓暗（2026-11-18 起不再往白裡褪）。
    test('in daylight the info strip dims toward black too; in the clear look only its content fades', async ({ mount, page }) => {
        await mountKinds(mount, page, { theme: 'daylight', lights: 'off', current: 'none' });
        await expect.poll(async () => (await pseudo(seam(page), '::after')).opacity).toBeCloseTo(0.6, 2);
        expect((await pseudo(seam(page), '::after')).background).toBe('rgb(0, 0, 0)');

        await setWallLook(page, { look: 'clear' });
        await expect(stage(page)).toHaveAttribute('data-bravais-look', 'clear');
        // 全透明檔的縫是半透明的紙：不往上塗，只把內容壓到 0.4。
        await expect.poll(async () => (await pseudo(seam(page), '::after')).opacity).toBe(0);
        await expect.poll(() => seam(page).locator('.bravais-seam-body').evaluate(node => Number(getComputedStyle(node).opacity))).toBeCloseTo(0.4, 2);
    });
});
