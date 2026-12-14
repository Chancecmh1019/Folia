// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { shouldRelayBravaisSeamWheel } from '@/library/suites/bravais/bravaisSeamWheel';

const fixture = (inner = '<span></span>') => {
    const section = document.createElement('section');
    section.innerHTML = '<div class="bravais-seam-track">' + inner + '</div>';
    document.body.append(section);
    const target = section.querySelector('.bravais-seam-track')!.firstElementChild!;
    const testAt = (init: WheelEventInit = {}, element: Element = target) => {
        const event = new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: 28, ...init });
        let allowed: boolean | undefined;
        element.addEventListener('wheel', (input) => { allowed = shouldRelayBravaisSeamWheel(input as WheelEvent); }, { once: true });
        element.dispatchEvent(event);
        return allowed;
    };
    return { section, target, testAt };
};
afterEach(() => { document.body.replaceChildren(); });

describe('Bravais seam wheel ownership', () => {
    it('relays seam chrome and the collapsed tab, but not the rest of the page', () => {
        const { section, testAt } = fixture();
        expect(testAt()).toBe(true);
        expect(testAt({}, section)).toBe(false);
        const tab = section.appendChild(document.createElement('button'));
        tab.className = 'bravais-seam-tab';
        expect(testAt({}, tab)).toBe(true);
    });

    it('does not take zoom, empty or non-cancellable events, editable controls or hidden chrome', () => {
        const { section, testAt } = fixture('<input><span></span>');
        const label = section.querySelector('span')!;
        expect(testAt()).toBe(false);
        expect(testAt({ ctrlKey: true }, label)).toBe(false);
        expect(testAt({ metaKey: true }, label)).toBe(false);
        expect(testAt({ deltaY: 0 }, label)).toBe(false);
        expect(testAt({ cancelable: false }, label)).toBe(false);
        section.setAttribute('data-bravais-seam-pointer', 'off');
        expect(testAt({}, label)).toBe(false);
    });

    it('leaves scrollable areas in charge only on their overflowing input axis', () => {
        const { target, testAt } = fixture('<div style="overflow-x: auto; overflow-y: hidden"><span></span></div>');
        Object.defineProperties(target, {
            clientWidth: { value: 120 }, scrollWidth: { value: 480 },
            clientHeight: { value: 30 }, scrollHeight: { value: 30 },
        });
        const label = target.firstElementChild!;
        expect(testAt({ shiftKey: true }, label)).toBe(false);
        expect(testAt({ deltaX: 27, deltaY: 0 }, label)).toBe(false);
        expect(testAt({}, label)).toBe(true);
    });
});
