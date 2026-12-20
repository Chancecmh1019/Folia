import React, { useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import { Check, ChevronRight, Store } from 'lucide-react';
import { providerDisplayName } from '../../../i18n/providerName';
import { omni } from '../../../services/onlineMusic/omni';
import { PlatformMark } from '../../login/PlatformMark';
import { manifestSourceName } from '../settings/pages/sources/sourcesModel';
import { onAccentColor } from '../settings/kit/kitTheme';
import { externalSourceName } from '../../external-sources/externalSourceName';
import { useSourcesOnboardingStore, type OnboardingSource } from './sourcesOnboarding';

// src/components/modal/playback-entry-view/SourcesOnboardingOptions.tsx
// 首啟引導的「您用哪些平臺聽歌」一頁（Folium 2.0 方案 §5.3，只有全新安裝的桌面版有）：每個內建音源一個勾選，預設都不勾。
// 名字和記號與「設定 → 音源」的行同一種取法：名字取模組清單給它的名字（按介面語言），沒有清單名的（宿主自帶的平臺）取平臺登記的；
// 記號取平臺登記的（只用字和顏色）。引導答完之前音源模組都不執行（方案 §5.3：沒勾的不能先聯網），所以這時一般還沒登記，
// 記號是按名字首字畫的中性灰。
// 每家一行緊湊的勾選（記號、名字、勾）；清單標了只用於匹配的（keepForMatching）不在格子裡各寫一遍，而是在格子下面用一句話
// 點名：不勾也留著，只給本地歌配歌詞和資訊。勾選只記在這裡，關掉引導時一次交給主程序。
// 最下面一句說 Navidrome：它是自建的伺服器，不是音源模組，不在這張表裡，在設定裡連線（維護者 2026-11-21：暫不遷成音源）。
// 按鈕關掉引導（按答完算）再開啟它在設定裡的連線處。
// 格子最後是 Folia 不再自帶、由第三方模組接上的音源（受信表的 external 行），每家一格，名字下面只注一句「第三方模組」，
// 可以勾；勾上就是下載推薦模組，在引導答完後安裝（sourcesOnboarding.ts）。社群模組開關和啟用的說明由安裝時主程式的確認框
// 自己講，這裡不預告。
// 「瀏覽更多音源模組」同樣關掉引導（按答完算），再開啟模組視窗、搜尋框裡帶上音源類的篩選。

// The registry's version, followed so names and marks appear once a source registers (module-level subscription).
const subscribeRegistry = (listener: () => void) => omni.subscribeProviders(listener);
const readRegistryVersion = () => omni.getProviderRegistryVersion();

type SourcesOnboardingOptionsProps = {
    isDaylight: boolean;
    accentColor: string;
    /** Closes the start prompt as answered and opens the Navidrome connection in Settings. */
    onOpenNavidrome?: () => void;
    /** Closes the start prompt as answered and opens the mods window on the source mods. */
    onBrowseSourceMods?: () => void;
};

export const SourcesOnboardingOptions: React.FC<SourcesOnboardingOptionsProps> = ({ isDaylight, accentColor, onOpenNavidrome, onBrowseSourceMods }) => {
    const { t, i18n } = useTranslation();
    const sources = useSourcesOnboardingStore(state => state.sources);
    const externals = useSourcesOnboardingStore(state => state.externals);
    const ticked = useSourcesOnboardingStore(state => state.ticked);
    const toggle = useSourcesOnboardingStore(state => state.toggle);
    useSyncExternalStore(subscribeRegistry, readRegistryVersion);

    const nameOf = (source: OnboardingSource): string => {
        if (source.name) return manifestSourceName(source.name, i18n.language, source.sourceId);
        const naming = omni.getProviderNaming(source.sourceId);
        return naming ? providerDisplayName(t, naming, source.sourceId) : source.sourceId;
    };
    const ordered = omni.sortSourceIds(sources.map(source => source.sourceId))
        .flatMap(sourceId => sources.filter(source => source.sourceId === sourceId));

    const kept = ordered.filter(source => source.keepForMatching).map(nameOf);
    // 勾上的音源裡清單帶了啟用說明的（enableNotice）：在格子下面各說一句。
    const notices = ordered
        .filter(source => ticked.has(source.sourceId) && source.enableNotice)
        .map(source => ({ sourceId: source.sourceId, text: `${nameOf(source)}${t('sourcesOnboarding.noticeSeparator')}${manifestSourceName(source.enableNotice, i18n.language, '')}` }));

    return (
        <>
            <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                {ordered.map(source => (
                    <SourceTick
                        key={source.sourceId}
                        sourceId={source.sourceId}
                        name={nameOf(source)}
                        isTicked={ticked.has(source.sourceId)}
                        onToggle={toggle}
                        isDaylight={isDaylight}
                        accentColor={accentColor}
                    />
                ))}
                {externals.map(external => (
                    <SourceTick
                        key={external.sourceId}
                        sourceId={external.sourceId}
                        name={externalSourceName(t, external.sourceId)}
                        tag={t('sourcesOnboarding.externalTag')}
                        isTicked={ticked.has(external.sourceId)}
                        onToggle={toggle}
                        isDaylight={isDaylight}
                        accentColor={accentColor}
                    />
                ))}
            </div>
            {kept.length > 0 && (
                <p className="mt-3 text-xs leading-relaxed opacity-70" style={{ color: 'var(--text-secondary)' }}>
                    {t('sourcesOnboarding.matchingNote', { names: kept.join(t('sourcesOnboarding.nameSeparator')), count: kept.length })}
                </p>
            )}
            {notices.map(notice => (
                <p key={notice.sourceId} className="mt-3 text-xs leading-relaxed opacity-70" style={{ color: 'var(--text-secondary)' }} data-onboarding-notice={notice.sourceId}>
                    {notice.text}
                </p>
            ))}
            {onOpenNavidrome && (
                <div data-onboarding-navidrome="" className="mt-3 flex items-center gap-3 text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                    <span className="min-w-0 flex-1 opacity-70">{t('sourcesOnboarding.navidromeNote')}</span>
                    <button
                        type="button"
                        onClick={onOpenNavidrome}
                        className={`inline-flex shrink-0 items-center gap-0.5 rounded-lg px-2.5 py-1 font-medium transition-colors ${isDaylight ? 'bg-black/[0.05] hover:bg-black/[0.09]' : 'bg-white/[0.06] hover:bg-white/[0.1]'}`}
                        style={{ color: 'var(--text-primary)' }}
                    >
                        {t('sourcesOnboarding.navidromeButton')}
                        <ChevronRight size={13} />
                    </button>
                </div>
            )}
            {onBrowseSourceMods && (
                <button
                    type="button"
                    data-onboarding-source-mods=""
                    onClick={onBrowseSourceMods}
                    className={`mt-3 inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${isDaylight ? 'bg-black/[0.05] hover:bg-black/[0.09]' : 'bg-white/[0.06] hover:bg-white/[0.1]'}`}
                    style={{ color: 'var(--text-primary)' }}
                >
                    <Store size={13} />
                    {t('sourcesOnboarding.moreSources')}
                    <ChevronRight size={13} />
                </button>
            )}
        </>
    );
};

type SourceTickProps = {
    sourceId: string;
    name: string;
    /** A second line under the name (a source whose recommended mod, from a third party, is downloaded). */
    tag?: string;
    isTicked: boolean;
    onToggle: (sourceId: string) => void;
    isDaylight: boolean;
    accentColor: string;
};

// One source's tick: its mark, its name and the box.
const SourceTick: React.FC<SourceTickProps> = ({ sourceId, name, tag, isTicked, onToggle, isDaylight, accentColor }) => {
    const frameClass = isTicked
        ? (isDaylight ? 'bg-white shadow-md' : 'bg-white/[0.07]')
        : (isDaylight ? 'bg-zinc-50 hover:bg-white' : 'bg-white/[0.03] hover:bg-white/[0.06]');
    return (
        <button
            type="button"
            role="checkbox"
            aria-checked={isTicked}
            onClick={() => onToggle(sourceId)}
            data-onboarding-source={sourceId}
            data-onboarding-external={tag ? '' : undefined}
            className={`flex items-center gap-2.5 rounded-xl border px-3 py-2 text-left transition-colors ${frameClass}`}
            style={{ borderColor: isTicked ? accentColor : (isDaylight ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,255,0.08)') }}
        >
            <PlatformMark providerId={sourceId} label={name} size={20} />
            <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium" style={{ color: 'var(--text-primary)' }}>{name}</span>
                {tag && <span className="block truncate text-[11px] leading-4 opacity-70" style={{ color: 'var(--text-secondary)' }}>{tag}</span>}
            </span>
            <span
                aria-hidden
                className="grid h-[18px] w-[18px] shrink-0 place-items-center rounded-md border transition-colors"
                style={isTicked
                    ? { backgroundColor: accentColor, borderColor: accentColor, color: onAccentColor(accentColor) }
                    : { borderColor: isDaylight ? 'rgba(0,0,0,0.2)' : 'rgba(255,255,255,0.25)' }}
            >
                {isTicked && <Check size={12} strokeWidth={3} />}
            </span>
        </button>
    );
};
