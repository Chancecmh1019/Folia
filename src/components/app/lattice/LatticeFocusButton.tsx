import { useMemo } from 'react';
import { Focus, GalleryHorizontal, House } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { usePlaybackStore } from '../../../stores/usePlaybackStore';
import { usePlayingSongLocatorStore } from '../../../stores/usePlayingSongLocatorStore';
import { getPlaybackSongKey } from '../../../utils/appPlaybackGuards';
import { PRIMARY_MODIFIER_LABEL } from '../../../utils/platform';
import WallToolsButton from '../../wall/WallToolsButton';
import type { WallToolsEntry, WallToolsQuickAction } from '../../wall/WallToolsRows';
import { useLatticeSettingsStore } from '../../../stores/useLatticeSettingsStore';
import { GridLocateButton } from '../playing-song-locator/GridLocateButton';
import { useRegisterWallLocate } from '../playing-song-locator/useRegisterWallLocate';
import type { LatticeTile } from './latticeModel';
import { locatePlayingSongOnWall, useWallPageKey } from './wallLocate';

// src/components/app/lattice/LatticeFocusButton.tsx
// The wall's corner. A compact Lattice-only utility panel: it borrows UnifiedPanel's anchored
// glass surface without bringing its cover, tabs or player-only state into the poster wall.
// 實測意見回饋 1 起按鈕、面板、燈光 / 疊色開關、幫助的外殼都在共享的 components/wall/WallToolsButton（bravais 也用）；
// 洗牌、主題、佇列、播放器四格與音量也由 wall 從 App 的牆面工具宿主組裝（與 bravais 同一套結構）。
// 這裡只給 Lattice 自己的：destination（主頁：總是回首頁）與幫助內容，以及按鈕上方的定位按鈕（`above`）：
// 一個集合頁的定位按鈕（GridLocateButton），意思和在那裡一樣——正在播放的歌在這面牆上有封面時亮起，按下是向牆要
// 那張封面（wallLocate.ts）。「聚焦當前歌曲」不在面板裡，定位由上方的按鈕做。
// 「切歌時自動聚焦」是面板裡的一個開關（命令面板的「Lattice 自動聚焦」是同一個設定），只在海報牆上給：
// 跟隨切歌只有 PosterWall（useLatticePlaybackFocus）讀這個設定，電臺牆不讀，那裡不畫這一行。
// 電臺牆（isRadio）：定位按鈕同樣在這裡，按下回到正在播放那張（瀏覽到別處時用；RadioWall 答這一問）；幫助換成電臺牆的操作。
// 播放佇列的牆（showsWallForm）面板裡有一格「牆面形態」：海報牆 / 電臺牆來回切；私人 FM 下固定是電臺牆，這一格置灰。
export default function LatticeFocusButton({ isDaylight, tiles, isRadio = false, showsWallForm = false, onGoHome }: {
    isDaylight: boolean;
    tiles: LatticeTile[];
    isRadio?: boolean;
    /** 這面牆畫的是播放佇列（不是探索頁的條目）：面板裡給切換牆面形態的那一格。 */
    showsWallForm?: boolean;
    onGoHome?: () => void;
}) {
    const { t } = useTranslation();
    // The song the locator asks about (a collection's page reads the same), and this wall's question.
    const playingSongKey = usePlaybackStore(state => (state.currentSong ? getPlaybackSongKey(state.currentSong) : null));
    const pageKey = useWallPageKey();
    const isLocateAsked = usePlayingSongLocatorStore(state => state.request?.collectionKey === pageKey);
    const isPlayingSongHere = useMemo(() => (
        playingSongKey !== null && tiles.some(tile => tile.id === playingSongKey)
    ), [playingSongKey, tiles]);

    const wallForm = useLatticeSettingsStore(state => state.latticeWallForm);
    const setWallForm = useLatticeSettingsStore(state => state.handleSetLatticeWallForm);
    const isFmMode = usePlaybackStore(state => state.isFmMode);
    const autoFocusOnSongChange = useLatticeSettingsStore(state => state.autoFocusOnSongChange);
    const handleToggleAutoFocusOnSongChange = useLatticeSettingsStore(state => state.handleToggleAutoFocusOnSongChange);
    const entries = useMemo((): WallToolsEntry[] => [
        ...(showsWallForm ? [{
            kind: 'action',
            id: 'lattice-wall-form',
            icon: GalleryHorizontal,
            label: t('options.latticeWallForm'),
            value: t(isFmMode ? 'options.latticeWallForm_radio' : `options.latticeWallForm_${wallForm}`),
            disabled: isFmMode,
            hint: isFmMode ? t('wallTools.wallFormFixedInFm') : undefined,
            keepOpen: true,
            onSelect: () => setWallForm(wallForm === 'radio' ? 'poster' : 'radio'),
        } satisfies WallToolsEntry] : []),
        ...(isRadio ? [] : [{
            kind: 'toggle',
            id: 'lattice-auto-focus',
            icon: Focus,
            label: t('options.latticeAutoFocusOnSongChange'),
            checked: autoFocusOnSongChange,
            onToggle: handleToggleAutoFocusOnSongChange,
        } satisfies WallToolsEntry]),
    ], [autoFocusOnSongChange, handleToggleAutoFocusOnSongChange, isFmMode, isRadio, setWallForm, showsWallForm, t, wallForm]);

    const destination: WallToolsQuickAction | undefined = onGoHome ? {
        id: 'go-home',
        icon: House,
        label: t('wallTools.goHome'),
        onSelect: onGoHome,
    } : undefined;

    // 緊湊檔裡上方的定位按鈕不畫，定位由進度條膠囊的封面按（progress-bar v3）。
    const locates = playingSongKey !== null;
    const locateTitle = t(isRadio ? 'home.latticeRadioBackToNow' : 'playlist.locatePlaying');
    useRegisterWallLocate('lattice', locates ? {
        run: locatePlayingSongOnWall,
        isHere: isPlayingSongHere,
        isSeeking: isLocateAsked,
        title: locateTitle,
    } : null, true);

    return (
        <WallToolsButton
            idPrefix="lattice-tools"
            label={t('home.latticeTools')}
            isDaylight={isDaylight}
            destination={destination}
            entries={entries}
            above={locates ? (
                <GridLocateButton
                    isDaylight={isDaylight}
                    accentColor="var(--text-accent)"
                    isHere={isPlayingSongHere}
                    isSeeking={isLocateAsked}
                    title={locateTitle}
                    onLocate={locatePlayingSongOnWall}
                />
            ) : undefined}
            help={(
                <>
                    <li>
                        <span>{t(isRadio ? 'home.latticeRadioHelpCard' : 'home.latticeHelpPoster')}</span>
                        <span className="lattice-tools-help-key"><kbd>ESC</kbd>{t('home.latticeHelpReturn')}</span>
                    </li>
                    <li><span>{t(isRadio ? 'home.latticeRadioHelpMove' : 'home.latticeHelpMove')}</span></li>
                    {!isRadio && (
                        <li>
                            <span>{t('home.latticeHelpCommands')}</span>
                            <kbd>S</kbd>
                        </li>
                    )}
                    <li>
                        <span>{t('home.latticeHelpOpen')}</span>
                        <kbd>{PRIMARY_MODIFIER_LABEL} + B</kbd>
                    </li>
                </>
            )}
        />
    );
}
