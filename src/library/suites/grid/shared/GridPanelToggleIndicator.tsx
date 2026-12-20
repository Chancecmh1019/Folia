import { PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useOneTimeHint } from '../../../../hooks/useOneTimeHint';

// src/library/suites/grid/shared/GridPanelToggleIndicator.tsx
// Grid 頂部標題上的面板開關提示。面板從左側切入，所以用方向性圖示而不是名詞標籤，
// 讓"點這裡會有東西從左邊出來"在靜止狀態就能讀出來；hover 整塊標題時才展開"展開/收起"文案。
//
// 呼叫方必須在外層可點選的標題元素上加 `group/grid-title`，文案展開靠這個命名 group 觸發。
// Tailwind 不能生成動態類名，所以 group 名固定。

const PANEL_TOGGLE_HINT_STORAGE_KEY = 'folia:gridPanelToggleHintSeen';

interface GridPanelToggleIndicatorProps {
    isOpen: boolean;
}

const GridPanelToggleIndicator = ({ isOpen }: GridPanelToggleIndicatorProps) => {
    const { t } = useTranslation();
    // 首次進入任意 grid 檢視時自我提示一次，解決存量使用者完全不知道標題可點的問題
    const shouldHint = useOneTimeHint(PANEL_TOGGLE_HINT_STORAGE_KEY);
    const Icon = isOpen ? PanelLeftClose : PanelLeftOpen;
    const label = t(isOpen ? 'ui.panelCollapse' : 'ui.panelExpand');

    return (
        <span
            className={`inline-flex shrink-0 items-center align-middle font-normal ${shouldHint ? 'grid-panel-toggle-hint' : ''}`}
            title={t('ui.panelHint')}
        >
            <Icon size={14} className="shrink-0 opacity-60 transition-opacity group-hover/grid-title:opacity-100" />
            <span
                className={`max-w-0 overflow-hidden opacity-0 transition-all duration-200 ease-out group-hover/grid-title:max-w-[5rem] group-hover/grid-title:opacity-100 ${shouldHint ? 'grid-panel-toggle-hint-label' : ''}`}
            >
                <span className="block whitespace-nowrap pl-1 text-[10px] leading-none">{label}</span>
            </span>
        </span>
    );
};

export default GridPanelToggleIndicator;
