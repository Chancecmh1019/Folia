import React, { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { BravaisSuiteArt, GridSuiteArt } from './librarySuiteArt';
import { OnboardingChoiceCards, type OnboardingChoiceArt, type OnboardingChoiceCard } from './OnboardingChoiceCards';
import {
    chooseLibrarySuite,
    listOnboardingLibrarySuiteIds,
    useActiveLibrarySuiteId,
} from '../../../library/app/librarySuiteChoice';
import type { LibrarySuiteId } from '../../../library/core/suite/suite.contract';

// src/components/modal/playback-entry-view/LibrarySuiteOnboardingOptions.tsx
// 首啟引導第一頁：資料庫用哪套介面（網格 / bravais）。卡片與第二頁「播放後進入的檢視」同一份 OnboardingChoiceCards。
// 寫入走設定頁「資料庫介面」同一條路（chooseLibrarySuite → switchLibrarySuite → useLibrarySuiteStore 的 `library_suite`），
// 高亮的是實際生效的 suite；點的就是正在用的那套時什麼都不寫（與設定頁一致：沒選過的人繼續跟隨初始選擇）。

const ART_BY_SUITE: Readonly<Record<string, OnboardingChoiceArt>> = {
    grid: GridSuiteArt,
    bravais: BravaisSuiteArt,
};

type LibrarySuiteOnboardingOptionsProps = {
    isDaylight: boolean;
    accentColor: string;
};

export const LibrarySuiteOnboardingOptions: React.FC<LibrarySuiteOnboardingOptionsProps> = ({ isDaylight, accentColor }) => {
    const { t } = useTranslation();
    const activeSuiteId = useActiveLibrarySuiteId();
    const suiteIds = listOnboardingLibrarySuiteIds();

    const cards = useMemo<OnboardingChoiceCard<LibrarySuiteId>[]>(() => suiteIds.map(id => ({
        value: id,
        art: ART_BY_SUITE[id] ?? GridSuiteArt,
        title: t(`librarySuiteOnboarding.${id}.title`),
        tag: t(`librarySuiteOnboarding.${id}.tag`),
        description: t(`librarySuiteOnboarding.${id}.description`),
    })), [suiteIds, t]);

    return (
        <OnboardingChoiceCards
            cards={cards}
            value={suiteIds.includes(activeSuiteId) ? activeSuiteId : null}
            onChange={chooseLibrarySuite}
            isDaylight={isDaylight}
            accentColor={accentColor}
            dataAttribute="data-onboarding-library-suite"
            gridClassName="grid-cols-2"
        />
    );
};
