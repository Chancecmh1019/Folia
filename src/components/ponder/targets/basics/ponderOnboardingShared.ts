import { PONDER_ONBOARDING_GEOMETRY as O } from '../../surfaces/basics/onboarding.geometry';
import type { PonderAnchorSource, PonderRelativeRect, PonderSurfaceKind } from '../../../../types/ponder';

// src/components/ponder/targets/basics/ponderOnboardingShared.ts
// 入門那一族目標共用的錨點。
//
// 檔名不是 *.target.ts：登入檔用 glob 收目標，共用件混進去會被當成一個缺 default export
// 的目標直接拋錯。

/** startsHidden 給那些「按了鍵才出現」的面：一進場就擺著的話，字幕在講一件已經發生的事。 */
export const onboardingSurface = (
    labelKey: string,
    surfaceKind: PonderSurfaceKind,
    startsHidden = false,
): Record<string, PonderAnchorSource> => ({
    page: {
        kind: 'synthetic',
        rect: { left: 0.5, top: 0.15, width: 0.56, height: 0.5, anchorX: 'center' },
        role: 'surface',
        surfaceKind,
        labelKey,
        startsHidden,
    },
});

const onIllustration = (rect: PonderRelativeRect, labelKey: string): PonderAnchorSource => (
    { kind: 'relative', from: 'page', rect, role: 'region', labelKey }
);

/** 那張講思索本身的示意圖，加上圖裡兩處可以被指到的東西。 */
export const ONBOARDING_ILLUSTRATION: Record<string, PonderAnchorSource> = {
    ...onboardingSurface('ponder.anchors.onboarding.page', 'ponder-onboarding'),
    component: onIllustration(O.cardC, 'ponder.anchors.onboarding.component'),
    capsule: onIllustration(O.capsule, 'ponder.anchors.onboarding.capsule'),
};
