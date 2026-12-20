import {
    resolveReducedMotion,
    useMotionSettingsStore,
    type MotionSurfaceId,
} from '../stores/useMotionSettingsStore';

// src/hooks/useReducedMotionFor.ts
// 元件讀「我這一面要不要降級」的唯一入口。
//
// 替代了散落在各處的 framer-motion `useReducedMotion()` 和裸 `matchMedia` 呼叫：那些寫法把
// 系統偏好直接焊死在元件裡，使用者無從覆蓋（issue #370）。改完之後元件程式碼裡不應再出現
// `prefers-reduced-motion` 字樣，只有 useMotionSettingsStore 認識那條 media query。
// 純 CSS 的動效讀 `<html data-reduce-motion>`，那個屬性由 store 自己同步，不經過這裡。

/** 訂閱某個動效面的降級狀態，隨設定和系統偏好變化重渲染。 */
export const useReducedMotionFor = (surface: MotionSurfaceId): boolean => (
    useMotionSettingsStore(state => resolveReducedMotion(state, surface))
);

export default useReducedMotionFor;
