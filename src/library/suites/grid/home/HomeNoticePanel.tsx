import React from 'react';
import type { LucideIcon } from 'lucide-react';

// src/library/suites/grid/home/HomeNoticePanel.tsx
// 網格首頁上一頁沒有卡片可鋪時居中的說明：一個圖示、一句標題、一段話，下面最多一個按鈕。
// Folia 組的佔位（聚合歌單的頁面還沒做，先給開啟速記簿的入口）與「一個線上音源都沒啟用」用它；
// 樣子跟線上頁的「無賬戶」面板（OnlineProviderAccountlessPanel）一致。

type HomeNoticePanelProps = {
    icon: LucideIcon;
    title: string;
    body: string;
    isDaylight: boolean;
    action?: { label: string; icon: LucideIcon; run: () => void };
    testId?: string;
};

const HomeNoticePanel: React.FC<HomeNoticePanelProps> = ({ icon: Icon, title, body, isDaylight, action, testId }) => (
    <div className="flex flex-1 w-full flex-col items-center justify-center space-y-6 px-4" data-testid={testId}>
        <div className={`w-20 h-20 rounded-3xl ${isDaylight ? 'bg-white/40 shadow-sm border border-black/5' : 'bg-white/5 border border-white/5'} flex items-center justify-center backdrop-blur-md`}>
            <Icon size={36} className="opacity-25" />
        </div>
        <div className="text-center max-w-md space-y-2">
            <h2 className="text-2xl font-bold opacity-90">{title}</h2>
            <p className="opacity-50 text-sm leading-6 whitespace-pre-line">{body}</p>
        </div>
        {action && (
            <button
                type="button"
                onClick={action.run}
                className="flex items-center gap-2 px-5 py-3 rounded-2xl font-bold text-sm transition-all hover:scale-105 cursor-pointer border bg-white text-black border-white shadow-md"
            >
                <action.icon size={16} />
                <span>{action.label}</span>
            </button>
        )}
    </div>
);

export default HomeNoticePanel;
