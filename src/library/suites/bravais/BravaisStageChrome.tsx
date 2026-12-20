import React, { useCallback } from 'react';
import { Blinds, PanelsTopLeft } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { GridLocateButton } from '../../../components/app/playing-song-locator/GridLocateButton';
import { useRegisterWallLocate } from '../../../components/app/playing-song-locator/useRegisterWallLocate';
import WallBackButton from '../../../components/wall/WallBackButton';
import WallToolsButton from '../../../components/wall/WallToolsButton';
import type { WallToolsEntry, WallToolsQuickAction } from '../../../components/wall/WallToolsRows';
import { useLibraryWallLookStore } from '../../../stores/useLibraryWallLookStore';
import { usePlayingSongLocatorStore } from '../../../stores/usePlayingSongLocatorStore';
import { PRIMARY_MODIFIER_LABEL } from '../../../utils/platform';
import type { LibraryWallLook } from '../../../utils/libraryWallLook';
import { BRAVAIS_HELP_ROWS } from './bravaisHelp';
import { nextWallLook } from './bravaisLook';
import type { BravaisBackStep } from './bravaisBack';

// src/library/suites/bravais/BravaisStageChrome.tsx
// bravais 牆上的兩顆浮層控制元件（實測意見回饋 1，設計稿 §7.5「浮層控制元件」），與 Lattice 共用 components/wall 的同一套：
// - 左上角隱藏式返回（WallBackButton concealed）：做什麼由 stage 按 bravaisBack 定——不在首頁根層時與縫裡的 ‹ 同一個返回
//   （先關面板 / 表單，再退層），可訪問名「返回」；首頁根層有歌時回到播放頁（「回到播放頁」），沒有歌時不畫。
//   z-index 在縫之下：縫正好開在左上角時讓縫的按鈕在上面。
// - 右下角工具按鈕（WallToolsButton）：結構與 Lattice 一致，公共部分（洗牌、主題、佇列、播放器、設定五格與音量滑條）由
//   components/wall 從 App 的牆面工具宿主（wallToolsHost）組裝，這裡只給 bravais 自己的三樣——
//   1. above：工具按鈕正上方的定位按鈕（GridLocateButton，與網格集合頁、Lattice 的同一顆；按下走外觀動作 locate-playing）；
//   2. destination：前往 Lattice（宿主的 onOpenLattice，首頁工具格「佇列拼貼」同一個入口；私人 FM 下停用並寫原因）；
//   3. entries：「牆面外觀」與透光（迴圈三檔，面板不收起）；共享的疊色開關、開燈 / 關燈在 wall 裡；幫助行在 bravaisHelp。
//   滑動開啟命令面板。不碰相機與顯示：定位走外觀動作的同一個實現，透光寫 app 層偏好（與命令面板的 wall-look 同一條路）。

const LOOK_LABEL_KEYS: Record<LibraryWallLook, string> = {
    solid: 'options.libraryWallLookSolid',
    partial: 'options.libraryWallLookPartial',
    clear: 'options.libraryWallLookClear',
};

type BravaisStageChromeProps = {
    isDaylight: boolean;
    /** 左上角返回此刻的去處（null：不畫）；run 在點選時按最新狀態再判一次。 */
    back: { step: BravaisBackStep; run: () => void } | null;
    /**
     * 定位按鈕（null：不畫，沒有歌在放，或首頁層上沒有這首）：run 是外觀動作 locate-playing，isHere 是歌在這一層裡
     * （按鈕亮起），pageKey 是這一層被定位器問的頁鍵（問著時按鈕轉圈；首頁層沒有）。
     */
    locatePlaying: { run: () => void; isHere: boolean; pageKey: string | null } | null;
    /** 進入 Lattice（stage 契約的 onOpenLattice）；預設時快捷動作裡沒有這一格。 */
    onOpenLattice?: () => void;
    /**
     * 工具按鈕此刻認領 App 的 dock（WallToolsDock）：牆顯示著（首頁層可互動、當前層歸 bravais），或正在交接裡離開（Lattice
     * 後認領、蓋在上面，按鈕不閃）。不在 dock 裡（元件探針）時不看它。
     */
    toolsClaimed?: boolean;
};

const BravaisStageChrome: React.FC<BravaisStageChromeProps> = ({
    isDaylight,
    back,
    locatePlaying,
    onOpenLattice,
    toolsClaimed = true,
}) => {
    const { t } = useTranslation();
    const look = useLibraryWallLookStore(state => state.look);
    const setLook = useLibraryWallLookStore(state => state.setLook);

    // 定位器正在問這一層（按鈕轉圈，與網格定位按鈕的「正在找」同一個意思）。
    const isLocateAsked = usePlayingSongLocatorStore(state => (
        locatePlaying?.pageKey != null && state.request?.collectionKey === locatePlaying.pageKey
    ));

    // 緊湊檔裡工具按鈕上方的定位按鈕不畫，定位由進度條膠囊的封面按（progress-bar v3）；牆不顯示時撤回。
    useRegisterWallLocate('bravais', locatePlaying ? {
        run: locatePlaying.run,
        isHere: locatePlaying.isHere,
        isSeeking: isLocateAsked,
        title: t('playlist.locatePlaying'),
    } : null, toolsClaimed);

    // 收起：dock 裡的按鈕是同一顆，進了 Lattice 不能還開著、換成 Lattice 的條目。私人 FM 下進去是電臺牆。
    const destination: WallToolsQuickAction | undefined = onOpenLattice ? {
        id: 'open-lattice',
        icon: PanelsTopLeft,
        label: t('libraryBravais.toolsLattice'),
        kbd: `${PRIMARY_MODIFIER_LABEL} + B`,
        onSelect: onOpenLattice,
    } : undefined;

    const entries = useCallback((): WallToolsEntry[] => [
        { kind: 'heading', id: 'appearance', label: t('libraryBravais.toolsAppearance') },
        {
            kind: 'action',
            id: 'wall-look',
            icon: Blinds,
            label: t('options.libraryWallLook'),
            value: t(LOOK_LABEL_KEYS[look]),
            keepOpen: true,
            onSelect: () => setLook(nextWallLook(look)),
        },
    ], [look, setLook, t]);

    return (
        <>
            {back && (
                <WallBackButton
                    label={back.step === 'player' ? t('libraryBravaisHome.backToPlayer') : t('libraryBravais.seamBack')}
                    onBack={back.run}
                    concealed
                />
            )}
            <WallToolsButton
                idPrefix="bravais-tools"
                label={t('libraryBravais.tools')}
                claimed={toolsClaimed}
                isDaylight={isDaylight}
                above={locatePlaying ? (
                    <GridLocateButton
                        isDaylight={isDaylight}
                        accentColor="var(--text-accent)"
                        isHere={locatePlaying.isHere}
                        isSeeking={isLocateAsked}
                        title={t('playlist.locatePlaying')}
                        onLocate={locatePlaying.run}
                    />
                ) : undefined}
                destination={destination}
                entries={entries}
                help={BRAVAIS_HELP_ROWS.map(row => (
                    <li key={row.id} data-bravais-help={row.id}>
                        <span>{t(row.labelKey)}</span>
                        <kbd>{row.kbd(PRIMARY_MODIFIER_LABEL)}</kbd>
                    </li>
                ))}
            />
        </>
    );
};

export default React.memo(BravaisStageChrome);
