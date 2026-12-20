// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';

// test/unit/shared/customSelect.test.ts
// CustomSelect 為 Folium 表單（#485）加的行為：捕獲階段的外部點選（命令面板根節點會攔 mousedown）、
// 焦點移走即收起、Escape 只關選單不驚動外層、↑↓/Enter 選擇、鍵盤高亮跟隨滾動（普通與虛擬化兩個分支）、
// compact 尺寸與呼叫方接管的觸發按鈕外觀、ariaLabelledBy 讓觸發按鈕的名字帶上當前值、i18n 佔位文字。
// 審查後補的：高亮按值記（onOpen 懶載入選項、選單開著選項變了，Enter 不會選到換進來的別的項）、
// Enter 落在當前值上只收起不報告、鍵盤開啟時把當前項滾進視野、select-only combobox 的
// aria-controls / aria-activedescendant（讀屏能聽到 ↑↓ 移到了哪一項）。

vi.mock('react-i18next', async importOriginal => ({
    ...(await importOriginal<typeof import('react-i18next')>()),
    useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'en' } }),
}));

import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { CustomSelect } from '@/components/shared/CustomSelect';
import type { CustomSelectOption } from '@/components/shared/CustomSelectMenu';
import { stepCustomSelectIndex } from '@/components/shared/useCustomSelectNavigation';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const OPTIONS = [
    { value: 'h264', label: 'H.264' },
    { value: 'hevc', label: 'HEVC' },
    { value: 'av1', label: 'AV1' },
];

let root: Root | null = null;
const windowListeners: Array<(event: KeyboardEvent) => void> = [];

/** jsdom 不實現元素滾動；用例按需裝上替身，結束後還原。 */
const scrollStubs: Array<() => void> = [];

afterEach(() => {
    act(() => root?.unmount());
    root = null;
    windowListeners.splice(0).forEach(listener => window.removeEventListener('keydown', listener));
    scrollStubs.splice(0).forEach(restore => restore());
    document.body.replaceChildren();
});

const stubElementMethod = (name: 'scrollTo' | 'scrollIntoView', impl: (this: HTMLElement, ...args: unknown[]) => void) => {
    const spy = vi.fn(impl);
    const descriptor = Object.getOwnPropertyDescriptor(Element.prototype, name);
    Object.defineProperty(Element.prototype, name, { configurable: true, writable: true, value: spy });
    scrollStubs.push(() => {
        if (descriptor) Object.defineProperty(Element.prototype, name, descriptor);
        else delete (Element.prototype as unknown as Record<string, unknown>)[name];
    });
    return spy;
};

type SelectProps = React.ComponentProps<typeof CustomSelect>;

/** 掛一個 CustomSelect；外層像命令面板那樣在 mousedown 上 stopPropagation，旁邊放一個可點的兄弟元素。 */
const renderSelect = (props: Partial<SelectProps> = {}) => {
    const onChange = vi.fn();
    const host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
    const render = (next: Partial<SelectProps> = {}) => act(() => root!.render(
        React.createElement(
            'div',
            { onMouseDown: (event: React.MouseEvent) => event.stopPropagation() },
            React.createElement('span', { 'data-testid': 'elsewhere' }, 'elsewhere'),
            React.createElement('span', { id: 'field-label' }, 'Video codec'),
            React.createElement('input', { 'data-testid': 'other-field', 'aria-label': 'Other field' }),
            React.createElement(CustomSelect, {
                value: 'hevc',
                options: OPTIONS,
                ariaLabel: 'Codec',
                onChange,
                ...props,
                ...next,
            }),
        ),
    ));
    render();
    const trigger = host.querySelector<HTMLButtonElement>('[aria-haspopup="listbox"]')!;
    const options = () => Array.from(document.querySelectorAll<HTMLButtonElement>('[role="option"]'));
    return { host, trigger, options, onChange, render };
};

/** 外層（命令面板、設定彈窗）在 window 冒泡階段聽按鍵，這裡用一個間諜頂替。 */
const listenLikeOuterLayer = () => {
    const spy = vi.fn();
    const listener = (event: KeyboardEvent) => spy(event.key);
    window.addEventListener('keydown', listener);
    windowListeners.push(listener);
    return spy;
};

const press = (target: Element, key: string) => act(() => {
    target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
});

/** 真實的指標點選：detail 至少為 1。jsdom 的 element.click() 的 detail 是 0，和空格啟用按鈕一樣。 */
const mouseClick = (target: Element) => act(() => {
    target.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 }));
});

/** 等一幀：虛擬化列表剛掛上時，滾動可能要等 react-window 把容器元素登記好。 */
const nextFrame = () => act(async () => {
    await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
});

const activeRows = () => Array.from(document.querySelectorAll<HTMLElement>('[data-active="true"]'));

/** 播放設定的音訊輸出：裝置還沒列舉時只有「預設」和補在末尾的已存裝置；Chromium 枚舉出來 default、communications 排在最前。 */
const SAVED_DEVICE_ONLY: CustomSelectOption[] = [
    { value: '', label: 'Default' },
    { value: 'abc', label: 'USB DAC' },
];
const ENUMERATED_DEVICES: CustomSelectOption[] = [
    { value: '', label: 'Default' },
    { value: 'default', label: 'Default - Speakers' },
    { value: 'communications', label: 'Communications - Speakers' },
    { value: 'speakers', label: 'Speakers' },
    { value: 'abc', label: 'USB DAC' },
];

describe('CustomSelect', () => {
    it('shows the selected label, and the translated placeholder when the value is not an option', () => {
        const { trigger, render } = renderSelect();
        expect(trigger.textContent).toBe('HEVC');
        render({ value: 'vp9' });
        expect(trigger.textContent).toBe('ui.selectPlaceholder');
        render({ value: 'vp9', placeholder: 'Pick one' });
        expect(trigger.textContent).toBe('Pick one');
    });

    it('opens on click, reports the picked option and closes', () => {
        const { trigger, options, onChange } = renderSelect();
        act(() => trigger.click());
        expect(trigger.getAttribute('aria-expanded')).toBe('true');
        expect(document.querySelector('[role="listbox"]')?.getAttribute('aria-label')).toBe('Codec');
        expect(options().map(option => option.textContent)).toEqual(['H.264', 'HEVC', 'AV1']);
        expect(options()[1].getAttribute('aria-selected')).toBe('true');

        act(() => options()[2].click());
        expect(onChange).toHaveBeenCalledWith('av1');
        expect(trigger.getAttribute('aria-expanded')).toBe('false');
    });

    it('stays shut while disabled, by pointer and by keyboard', () => {
        const { trigger, onChange } = renderSelect({ disabled: true });
        expect(trigger.disabled).toBe(true);
        act(() => trigger.click());
        press(trigger, 'ArrowDown');
        expect(trigger.getAttribute('aria-expanded')).toBe('false');
        expect(onChange).not.toHaveBeenCalled();
    });

    it('closes on a press elsewhere even inside a container that stops mousedown from bubbling', () => {
        const { host, trigger } = renderSelect();
        act(() => trigger.click());
        expect(trigger.getAttribute('aria-expanded')).toBe('true');

        // 選單自己身上的按下不算外部。
        act(() => {
            document.querySelector('[role="listbox"]')!.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
        });
        expect(trigger.getAttribute('aria-expanded')).toBe('true');

        act(() => {
            host.querySelector('[data-testid="elsewhere"]')!.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
        });
        expect(trigger.getAttribute('aria-expanded')).toBe('false');
    });

    it('closes when focus moves outside, so a later Enter belongs to the new focus', () => {
        const outer = listenLikeOuterLayer();
        const { host, trigger, onChange } = renderSelect();
        act(() => trigger.click());
        const other = host.querySelector<HTMLInputElement>('[data-testid="other-field"]')!;
        act(() => other.focus());
        expect(trigger.getAttribute('aria-expanded')).toBe('false');

        press(other, 'Enter');
        expect(onChange).not.toHaveBeenCalled();
        expect(outer).toHaveBeenCalledWith('Enter');
    });

    it('lets Escape close only the menu, then hands Escape back to the outer layer', () => {
        const outer = listenLikeOuterLayer();
        const { trigger } = renderSelect();
        act(() => trigger.click());

        press(trigger, 'Escape');
        expect(trigger.getAttribute('aria-expanded')).toBe('false');
        expect(outer).not.toHaveBeenCalled();
        expect(document.activeElement).toBe(trigger);

        press(trigger, 'Escape');
        expect(outer).toHaveBeenCalledWith('Escape');
    });

    it('opens with the arrow keys, walks the options and picks with Enter without the outer layer seeing it', () => {
        const outer = listenLikeOuterLayer();
        const { trigger, options, onChange } = renderSelect();
        trigger.focus();

        press(trigger, 'ArrowDown');
        expect(trigger.getAttribute('aria-expanded')).toBe('true');
        // 開啟時高亮當前選中項。
        expect(options()[1].getAttribute('data-active')).toBe('true');

        press(trigger, 'ArrowDown');
        expect(options()[2].getAttribute('data-active')).toBe('true');
        press(trigger, 'ArrowDown');
        expect(options()[2].getAttribute('data-active')).toBe('true');
        press(trigger, 'Home');
        expect(options()[0].getAttribute('data-active')).toBe('true');

        press(trigger, 'Enter');
        expect(onChange).toHaveBeenCalledWith('h264');
        expect(trigger.getAttribute('aria-expanded')).toBe('false');
        expect(outer).not.toHaveBeenCalled();
    });

    it('follows the pointer and drops a pointer highlight when it leaves the menu', () => {
        const { trigger, options } = renderSelect();
        mouseClick(trigger);
        act(() => { options()[0].dispatchEvent(new MouseEvent('mousemove', { bubbles: true })); });
        expect(options()[0].getAttribute('data-active')).toBe('true');

        act(() => {
            document.querySelector('[role="listbox"]')!.dispatchEvent(new MouseEvent('mouseout', { bubbles: true, relatedTarget: document.body }));
        });
        expect(options()[0].getAttribute('data-active')).toBeNull();
        expect(options()[1].getAttribute('data-active')).toBe('true');
    });

    it('scrolls the keyboard highlight into view in a short list, opening by keyboard included, but not a pointer highlight', () => {
        const scrollIntoView = stubElementMethod('scrollIntoView', () => {});
        const { trigger, options } = renderSelect();
        trigger.focus();
        // 用鍵盤開啟：當前項（第 2 項）滾進視野。
        press(trigger, 'ArrowDown');
        expect(scrollIntoView).toHaveBeenCalledTimes(1);
        expect(scrollIntoView.mock.contexts[0]).toBe(options()[1]);

        press(trigger, 'ArrowDown');
        expect(scrollIntoView).toHaveBeenCalledTimes(2);
        expect(scrollIntoView.mock.contexts[1]).toBe(options()[2]);
        expect(scrollIntoView).toHaveBeenLastCalledWith({ block: 'nearest' });

        act(() => { options()[0].dispatchEvent(new MouseEvent('mousemove', { bubbles: true })); });
        expect(options()[0].getAttribute('data-active')).toBe('true');
        expect(scrollIntoView).toHaveBeenCalledTimes(2);

        // 滑鼠開啟不滾（同改動前）；空格啟用按鈕補發的 click（detail 0）算鍵盤開啟。
        press(trigger, 'Escape');
        mouseClick(trigger);
        expect(trigger.getAttribute('aria-expanded')).toBe('true');
        expect(scrollIntoView).toHaveBeenCalledTimes(2);
        press(trigger, 'Escape');
        act(() => trigger.click());
        expect(scrollIntoView).toHaveBeenCalledTimes(3);
        expect(scrollIntoView.mock.contexts[2]).toBe(options()[1]);
    });

    it('opens a long (virtualized) list by keyboard scrolled to the current option, and by mouse where it was', async () => {
        const scrollTo = stubElementMethod('scrollTo', function (options) {
            this.scrollTop = (options as ScrollToOptions).top ?? this.scrollTop;
            this.dispatchEvent(new Event('scroll'));
        });
        const commands = Array.from({ length: 125 }, (_, index) => ({ value: `c-${index}`, label: `Command ${index}` }));
        const { trigger, onChange } = renderSelect({ value: 'c-60', options: commands });
        const row = (index: number) => document.querySelector<HTMLElement>(`[data-option-index="${index}"]`);
        trigger.focus();

        press(trigger, 'ArrowDown');
        await nextFrame();
        // 第 60 行底邊貼到視口底邊（行高 40 + 間距 2，列表高 228），渲染出來並且高亮。
        expect(scrollTo).toHaveBeenLastCalledWith(expect.objectContaining({ top: 61 * 42 - 228 }));
        expect(row(60)?.getAttribute('data-active')).toBe('true');
        expect(activeRows()).toHaveLength(1);
        expect(trigger.getAttribute('aria-activedescendant')).toBe(row(60)!.id);

        // 下一格是 61，而不是從看不見的 60 跳過去。
        press(trigger, 'ArrowDown');
        expect(row(61)?.getAttribute('data-active')).toBe('true');
        press(trigger, 'ArrowUp');
        press(trigger, 'Enter');
        expect(onChange).not.toHaveBeenCalled();

        scrollTo.mockClear();
        mouseClick(trigger);
        await nextFrame();
        expect(trigger.getAttribute('aria-expanded')).toBe('true');
        expect(scrollTo).not.toHaveBeenCalled();
    });

    it('walks a long (virtualized) list by keyboard: the highlight row is scrolled in and rendered active', () => {
        // react-window 的 scrollToRow 落到容器的 scrollTo；替身照真瀏覽器那樣改 scrollTop 併發 scroll。
        const scrollTo = stubElementMethod('scrollTo', function (options) {
            this.scrollTop = (options as ScrollToOptions).top ?? this.scrollTop;
            this.dispatchEvent(new Event('scroll'));
        });
        const longOptions = Array.from({ length: 30 }, (_, index) => ({ value: `opt-${index}`, label: `Option ${index}` }));
        const outer = listenLikeOuterLayer();
        const { trigger, onChange } = renderSelect({ value: 'opt-0', options: longOptions });
        const row = (index: number) => document.querySelector<HTMLElement>(`[data-option-index="${index}"]`);
        trigger.focus();

        press(trigger, 'ArrowDown');
        expect(trigger.getAttribute('aria-expanded')).toBe('true');
        // 虛擬化分支：起初只渲染視口加 overscan 的幾行，第 12 行還不在 DOM 裡。
        expect(row(0)?.getAttribute('data-active')).toBe('true');
        expect(row(12)).toBeNull();

        for (let step = 0; step < 12; step += 1) press(trigger, 'ArrowDown');
        // 選單 maxHeight 240 減內邊距 12 = 列表高 228；行高 40 + 間距 2。第 12 行底邊貼到視口底邊。
        expect(scrollTo).toHaveBeenLastCalledWith(expect.objectContaining({ top: 13 * 42 - 228 }));
        expect(row(12)?.getAttribute('data-active')).toBe('true');
        expect(document.querySelectorAll('[data-active="true"]')).toHaveLength(1);

        // 指標高亮不滾動。
        const scrollCalls = scrollTo.mock.calls.length;
        act(() => { row(10)!.dispatchEvent(new MouseEvent('mousemove', { bubbles: true })); });
        expect(row(10)?.getAttribute('data-active')).toBe('true');
        expect(row(12)?.getAttribute('data-active')).toBeNull();
        expect(scrollTo.mock.calls.length).toBe(scrollCalls);

        press(trigger, 'End');
        expect(row(29)?.getAttribute('data-active')).toBe('true');
        press(trigger, 'Enter');
        expect(onChange).toHaveBeenCalledWith('opt-29');
        expect(outer).not.toHaveBeenCalled();
    });

    it('keeps the highlight on the same option when the options change under the open menu', () => {
        const { trigger, options, onChange, render } = renderSelect({ value: 'abc', options: SAVED_DEVICE_ONLY });
        trigger.focus();
        press(trigger, 'Enter');
        expect(options()[1].getAttribute('data-active')).toBe('true');

        render({ options: ENUMERATED_DEVICES });
        expect(activeRows().map(row => row.textContent)).toEqual(['USB DAC']);
        expect(trigger.getAttribute('aria-activedescendant')).toBe(options()[4].id);

        // 高亮沒動過：這是「Enter 開啟、Enter 關閉」，不會把輸出切到第二行換進來的 default。
        press(trigger, 'Enter');
        expect(onChange).not.toHaveBeenCalled();
        expect(trigger.getAttribute('aria-expanded')).toBe('false');

        // ↑ 從當前裝置往上走。
        press(trigger, 'ArrowDown');
        press(trigger, 'ArrowUp');
        expect(activeRows().map(row => row.textContent)).toEqual(['Speakers']);
        press(trigger, 'Enter');
        expect(onChange).toHaveBeenCalledWith('speakers');
    });

    it('keeps the highlight on the current value when onOpen fills the options in later', async () => {
        let finishEnumeration!: () => void;
        const enumerated = new Promise<void>(resolve => { finishEnumeration = resolve; });
        const onChange = vi.fn();
        const LazyOutput: React.FC = () => {
            const [devices, setDevices] = React.useState<CustomSelectOption[] | null>(null);
            return React.createElement(CustomSelect, {
                value: 'abc',
                options: devices ?? SAVED_DEVICE_ONLY,
                ariaLabel: 'Output',
                // 同 PlaybackSettingsSubview 的 ensureAudioOutputDevicesLoaded：開啟時才去列舉。
                onOpen: () => { void enumerated.then(() => setDevices(ENUMERATED_DEVICES)); },
                onChange,
            });
        };
        const host = document.createElement('div');
        document.body.appendChild(host);
        root = createRoot(host);
        act(() => root!.render(React.createElement(LazyOutput)));
        const trigger = host.querySelector<HTMLButtonElement>('[role="combobox"]')!;
        trigger.focus();

        press(trigger, 'ArrowDown');
        await act(async () => {
            finishEnumeration();
            await enumerated;
        });
        expect(document.querySelectorAll('[role="option"]')).toHaveLength(5);
        expect(activeRows().map(row => row.textContent)).toEqual(['USB DAC']);

        press(trigger, 'ArrowUp');
        expect(activeRows().map(row => row.textContent)).toEqual(['Speakers']);
        press(trigger, 'ArrowDown');
        press(trigger, 'Enter');
        expect(onChange).not.toHaveBeenCalled();
    });

    it('closes without reporting when Enter lands on the current value, while a click on it still reports', () => {
        const outer = listenLikeOuterLayer();
        const { trigger, options, onChange } = renderSelect();
        trigger.focus();

        // 改動前的「Enter 開啟、Enter 關閉」：不呼叫 onChange，外層也收不到。
        press(trigger, 'Enter');
        expect(trigger.getAttribute('aria-expanded')).toBe('true');
        press(trigger, 'Enter');
        expect(trigger.getAttribute('aria-expanded')).toBe('false');
        expect(document.activeElement).toBe(trigger);

        // 走開再走回當前項也一樣。
        press(trigger, 'ArrowDown');
        press(trigger, 'ArrowDown');
        press(trigger, 'ArrowUp');
        press(trigger, 'Enter');
        expect(trigger.getAttribute('aria-expanded')).toBe('false');
        expect(onChange).not.toHaveBeenCalled();
        expect(outer).not.toHaveBeenCalled();

        // 滑鼠點當前項照舊報告（改動前就是這樣；FoliumSelectField 靠它把陳舊的儲存值寫成顯示值）。
        mouseClick(trigger);
        act(() => options()[1].click());
        expect(onChange).toHaveBeenCalledWith('hevc');
    });

    it('is a select-only combobox whose active descendant follows the highlight into the listbox it controls', () => {
        const { trigger, options } = renderSelect();
        expect(trigger.getAttribute('role')).toBe('combobox');
        expect(trigger.getAttribute('aria-haspopup')).toBe('listbox');
        expect(trigger.hasAttribute('aria-controls')).toBe(false);
        expect(trigger.hasAttribute('aria-activedescendant')).toBe(false);

        trigger.focus();
        press(trigger, 'ArrowDown');
        const listbox = document.querySelector('[role="listbox"]')!;
        expect(listbox.id).not.toBe('');
        expect(trigger.getAttribute('aria-controls')).toBe(listbox.id);
        const ids = options().map(option => option.id);
        expect(ids.every(id => id !== '')).toBe(true);
        expect(new Set(ids).size).toBe(ids.length);
        expect(trigger.getAttribute('aria-activedescendant')).toBe(ids[1]);

        // 焦點不離開觸發按鈕，靠 aria-activedescendant 告訴讀屏移到了哪一項；指標高亮也一樣。
        press(trigger, 'ArrowDown');
        expect(document.activeElement).toBe(trigger);
        expect(trigger.getAttribute('aria-activedescendant')).toBe(ids[2]);
        act(() => { options()[0].dispatchEvent(new MouseEvent('mousemove', { bubbles: true })); });
        expect(trigger.getAttribute('aria-activedescendant')).toBe(ids[0]);

        press(trigger, 'Escape');
        expect(trigger.hasAttribute('aria-controls')).toBe(false);
        expect(trigger.hasAttribute('aria-activedescendant')).toBe(false);
    });

    it('keeps options owned by the listbox in the virtualized branch and tells their position', async () => {
        stubElementMethod('scrollTo', function (options) {
            this.scrollTop = (options as ScrollToOptions).top ?? this.scrollTop;
            this.dispatchEvent(new Event('scroll'));
        });
        const longOptions = Array.from({ length: 30 }, (_, index) => ({ value: `opt-${index}`, label: `Option ${index}` }));
        const { trigger } = renderSelect({ value: 'opt-0', options: longOptions });
        trigger.focus();
        press(trigger, 'ArrowDown');
        await nextFrame();

        const listbox = document.querySelector('[role="listbox"]')!;
        // react-window 的容器預設 role=list，夾在中間會讓 option 脫離 listbox。
        expect(listbox.querySelector('[role="list"]')).toBeNull();
        const first = listbox.querySelector<HTMLElement>('[data-option-index="0"]')!;
        expect(first.getAttribute('role')).toBe('option');
        expect(first.getAttribute('aria-setsize')).toBe('30');
        expect(first.getAttribute('aria-posinset')).toBe('1');
        expect(trigger.getAttribute('aria-activedescendant')).toBe(first.id);
    });

    it('names an otherwise unnamed combobox by its shown value, as the old button was', () => {
        const { trigger } = renderSelect({ ariaLabel: undefined });
        expect(trigger.hasAttribute('aria-label')).toBe(false);
        const valueId = trigger.getAttribute('aria-labelledby')!;
        expect(document.getElementById(valueId)?.textContent).toBe('HEVC');
        expect(trigger.contains(document.getElementById(valueId))).toBe(true);
    });

    it('names the trigger by ariaLabelledBy plus its shown value, and the menu by ariaLabel', () => {
        const labelled = renderSelect({ ariaLabelledBy: 'field-label' });
        const ids = labelled.trigger.getAttribute('aria-labelledby')!.split(/\s+/);
        const name = () => ids.map(id => document.getElementById(id)?.textContent).join(' ');
        expect(ids[0]).toBe('field-label');
        expect(name()).toBe('Video codec HEVC');
        expect(labelled.trigger.hasAttribute('aria-label')).toBe(false);
        act(() => labelled.trigger.click());
        expect(document.querySelector('[role="listbox"]')?.getAttribute('aria-label')).toBe('Codec');
        act(() => labelled.options()[0].click());
        expect(labelled.onChange).toHaveBeenCalledWith('h264');
        labelled.render({ value: 'h264' });
        expect(name()).toBe('Video codec H.264');
        act(() => root!.unmount());
        root = null;
        document.body.replaceChildren();

        // 沒有 ariaLabel 時列表也由同一組 id 命名。
        const unnamedMenu = renderSelect({ ariaLabel: undefined, ariaLabelledBy: 'field-label' });
        act(() => unnamedMenu.trigger.click());
        const listbox = document.querySelector('[role="listbox"]')!;
        expect(listbox.hasAttribute('aria-label')).toBe(false);
        expect(listbox.getAttribute('aria-labelledby')).toBe('field-label');
        act(() => root!.unmount());
        root = null;
        document.body.replaceChildren();

        // 不傳 ariaLabelledBy：標記與原來一致，按鈕只有 aria-label，顯示值的 span 不帶 id。
        const plain = renderSelect();
        expect(plain.trigger.getAttribute('aria-label')).toBe('Codec');
        expect(plain.trigger.hasAttribute('aria-labelledby')).toBe(false);
        expect(plain.trigger.querySelector('span')?.hasAttribute('id')).toBe(false);
    });

    it('keeps the settings-page trigger by default and hands the surface to the caller when asked', () => {
        const plain = renderSelect();
        expect(plain.trigger.style.backgroundColor).toBe('var(--overlay-medium)');
        act(() => root!.unmount());
        root = null;
        document.body.replaceChildren();

        const compact = renderSelect({
            size: 'compact',
            triggerClassName: 'field-class',
            triggerStyle: { border: '1px solid red' },
        });
        expect(compact.trigger.className).toContain('field-class');
        expect(compact.trigger.style.backgroundColor).toBe('');
        expect(compact.trigger.style.border).toBe('1px solid red');
    });
});

describe('stepCustomSelectIndex', () => {
    it('starts from the ends without a highlight and clamps instead of wrapping', () => {
        expect(stepCustomSelectIndex(-1, 1, 3)).toBe(0);
        expect(stepCustomSelectIndex(-1, -1, 3)).toBe(2);
        expect(stepCustomSelectIndex(2, 1, 3)).toBe(2);
        expect(stepCustomSelectIndex(0, -1, 3)).toBe(0);
        expect(stepCustomSelectIndex(1, 1, 3)).toBe(2);
        expect(stepCustomSelectIndex(5, 1, 3)).toBe(0);
        expect(stepCustomSelectIndex(0, 1, 0)).toBe(-1);
    });
});

it('shows disabled language options but does not select them by mouse or keyboard', () => {
    const { trigger, options, onChange } = renderSelect({
        value: 'en',
        options: [
            { value: 'zh-TW', label: '繁體中文' },
            { value: 'en', label: 'English' },
            { value: 'ja', label: '日本語', disabled: true },
            { value: 'ko', label: '한국어', disabled: true },
        ],
    });
    press(trigger, 'Enter');
    expect(options().map(option => option.textContent)).toEqual(['繁體中文', 'English', '日本語', '한국어']);
    for (const option of options().slice(2)) {
        expect(option.disabled).toBe(true);
        expect(option.getAttribute('aria-disabled')).toBe('true');
        mouseClick(option);
        press(trigger, 'ArrowDown');
        press(trigger, 'Enter');
        expect(onChange).not.toHaveBeenCalled();
        expect(trigger.getAttribute('aria-expanded')).toBe('true');
    }
    press(trigger, 'Home');
    press(trigger, 'Enter');
    expect(onChange).toHaveBeenCalledExactlyOnceWith('zh-TW');
});
