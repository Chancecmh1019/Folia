// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { isSliderKey, isTextEntryTarget } from '../../../src/utils/keyboardTargets';

// test/unit/utils/sliderKeys.test.ts
// 面板的音量滑桿是應用自己畫的（一個 role="slider" 的 div），不是 <input>，所以不被
// isTextEntryTarget 擋住。焦點在它上面時按左右方向鍵，全域性快捷鍵（播放頁快退快進 5 秒）
// 必須讓路，否則一下按鍵既改音量又跳進度。這個錯從介面上很難想到去試。

const slider = () => {
    const element = document.createElement('div');
    element.setAttribute('role', 'slider');
    element.tabIndex = 0;
    return element;
};

describe('isSliderKey', () => {
    it('方向键、Home、End 落在滑杆上时是滑杆的', () => {
        const target = slider();
        for (const key of ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End']) {
            expect(isSliderKey({ target, key })).toBe(true);
        }
    });

    it('滑杆上的空格和字母仍然是快捷键', () => {
        const target = slider();
        expect(isSliderKey({ target, key: ' ' })).toBe(false);
        expect(isSliderKey({ target, key: 'g' })).toBe(false);
        expect(isTextEntryTarget(target)).toBe(false);
    });

    it('方向键落在别的东西上时不归滑杆', () => {
        expect(isSliderKey({ target: document.createElement('button'), key: 'ArrowLeft' })).toBe(false);
        expect(isSliderKey({ target: null, key: 'ArrowLeft' })).toBe(false);
    });
});

// 面板裡開啟著的選單（role="menu"）：焦點在它的一條上時，空格是選這一條，不是播放 / 暫停；
// 選單自己不攔空格和回車，靠全域性快捷鍵來問 isTextEntryTarget。
describe('菜单里的条目', () => {
    it('算作正在读键盘的控件，菜单外面的按钮不算', () => {
        const menu = document.createElement('div');
        menu.setAttribute('role', 'menu');
        const entry = menu.appendChild(document.createElement('button'));
        expect(isTextEntryTarget(entry)).toBe(true);
        expect(isTextEntryTarget(document.createElement('button'))).toBe(false);
    });
});
