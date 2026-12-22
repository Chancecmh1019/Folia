import React, { useEffect, useState } from 'react';
import { FoliumSettingsCard } from '../../src/mods/params/FoliumSettingsCard';
import { createFoliumParamAccess } from '../../src/mods/params/paramStore';
import type { FoliumSetting } from '../../src/mods/folium/contract';
import { DEFAULT_THEME } from '../../src/services/baseThemes';
import type { ProbeDefinition } from './definition';
// dev/probes/foliumSelectField.probe.tsx

const SCHEMA: FoliumSetting[] = [
    { key: 'fileName', type: 'text', label: { en: 'File name' }, defaultValue: 'folia-export' },
    {
        key: 'codec',
        type: 'select',
        label: { en: 'Codec' },
        defaultValue: 'hevc',
        options: [
            { value: 'h264', label: { en: 'H.264' } },
            { value: 'hevc', label: { en: 'HEVC' } },
            { value: 'prores', label: { en: 'ProRes 4444' } },
        ],
    },
    // 超過虛擬化閾值（24 項）的長列表，預設值落在視口以下：鍵盤開啟要把它滾進視野。
    {
        key: 'preset',
        type: 'select',
        label: { en: 'Preset' },
        defaultValue: 'preset-30',
        options: Array.from({ length: 40 }, (_, index) => ({ value: `preset-${index}`, label: { en: `Preset ${index}` } })),
    },
];

const access = createFoliumParamAccess('probe:folium-select-field', SCHEMA);

/**
 * 模組 select 引數換成宿主 CustomSelect（#485）後，只有真實瀏覽器量得準的部分：
 * compact 觸發按鈕與同一表單裡的文本框等高、寬度一致；觸發按鈕的可訪問名是「欄位名 當前值」；
 * 滑鼠按下選項時焦點移到選項上，選單不因 focusin 提前收起；外層像命令面板那樣在 mousedown 上
 * stopPropagation 時點別處仍能收起；Escape 只關選單，外層（window 上的 keydown）收不到；
 * 觸發按鈕是 combobox，aria-activedescendant 指向高亮項；Preset 是走虛擬化分支的長列表，
 * 當前值在視口以下，用鍵盤開啟時要滾到它。data-probe-outer-escapes 記外層收到的 Escape 次數。
 */
const FoliumSelectFieldProbe: React.FC = () => {
    const [outerEscapes, setOuterEscapes] = useState(0);

    useEffect(() => {
        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape') setOuterEscapes((count) => count + 1);
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, []);

    return (
        <div
            className="min-h-screen bg-zinc-950 p-10 text-zinc-100"
            style={{ '--text-primary': '#f4f4f5', '--text-secondary': '#a1a1aa' } as React.CSSProperties}
            data-probe-outer-escapes={outerEscapes}
        >
            <div className="w-[420px]" onMouseDown={(event) => event.stopPropagation()}>
                {/* 放在卡片上方：選單向下展開，放下方會被選單蓋住、點不到。 */}
                <p className="mb-4 text-xs text-zinc-400" data-probe-elsewhere>
                    Elsewhere inside the palette-like container
                </p>
                <FoliumSettingsCard
                    modId="probe-mod"
                    where="probe settings section"
                    entryKind="settings-section"
                    entryId="probe-mod.export"
                    title={{ en: 'Export' }}
                    fallbackTitle="Export"
                    access={access}
                    theme={DEFAULT_THEME}
                    isDaylight={false}
                    controlCardBg="rgba(0,0,0,0.2)"
                    description="Folium settings card with a text field and a select field"
                />
            </div>
        </div>
    );
};

const definition: ProbeDefinition = {
    id: 'foliumSelectField',
    title: 'Folium 表單 · select 引數用宿主下拉',
    description: 'compact 下拉與文本框等高；攔 mousedown 的容器裡點別處能收起；Escape 只關選單不驚動外層；長列表用鍵盤開啟滾到當前項。',
    Component: FoliumSelectFieldProbe,
};

export default definition;
