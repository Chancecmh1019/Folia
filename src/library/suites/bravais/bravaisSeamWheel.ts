// The seam is a sibling of the wall field, so a wheel gesture starting on
// non-scrollable seam chrome has to be forwarded to the existing pan engine.
const SCROLLABLE = /^(auto|scroll|overlay)$/;
const SEAM_REGION = '.bravais-seam-track, .bravais-seam-tab';

export function shouldRelayBravaisSeamWheel(event: WheelEvent): boolean {
    const node = event.target;
    if (!(node instanceof Element) || !event.cancelable || event.defaultPrevented || event.ctrlKey || event.metaKey) return false;
    const region = node.closest(SEAM_REGION);
    if (!region || region.closest('[data-bravais-seam-pointer="off"]')
        || node.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"]), [role="slider"], [inert]')) return false;

    const dx = event.shiftKey && !event.deltaX ? event.deltaY : event.deltaX;
    const dy = event.shiftKey && !event.deltaX ? 0 : event.deltaY;
    if (!dx && !dy) return false;
    for (let target: Element | null = node; target; target = target.parentElement) {
        const style = getComputedStyle(target);
        // Keep a gesture inside a real scroll region even at its edge. Inertia
        // at the end of a long description should not suddenly move the wall.
        if ((dx && SCROLLABLE.test(style.overflowX) && target.scrollWidth > target.clientWidth)
            || (dy && SCROLLABLE.test(style.overflowY) && target.scrollHeight > target.clientHeight)) return false;
        if (target === region) break;
    }
    return true;
}
