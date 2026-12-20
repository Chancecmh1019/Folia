import React, { createContext, useContext, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { LibraryNavigationContext } from '../../core/suite/suite.contract';
import { buildBravaisCrumbs, type BravaisCrumb } from './bravaisCrumbs';
import type { BravaisLayer } from './bravaisLayer';
import './bravaisCrumbs.css';

// src/library/suites/bravais/BravaisSeamCrumbs.tsx
// 縫裡可點的麵包屑（B11，規則在 bravaisCrumbs）：根與中間層點了經層描述的 onPopTo 跳層（宿主走瀏覽器歷史退回，
// beforeBack 由彈棧通知跑一次，這裡不跑、也不先關面板——導航層會越過面板記錄）；當前層在面板開著時點它 = 關面板；
// 「…」原地展開摺疊的中間層。導航快照（深度、來源、各層名字）由 BravaisSeam 經 context 給，不再沿著縫的各套內容逐層傳。
// 展開時折起來的那幾層依次淡入、從左邊滑一點進來（CSS，只動 transform / opacity，降低動效時只淡入）；焦點原本在「…」上
// 的，落到展開出來的第一層（「…」隨展開解除安裝）。收起只隨換層發生，由縫的整條翻轉帶過。

const EMPTY_NAVIGATION: LibraryNavigationContext = { depth: 0, origin: null, activeType: null };

/** BravaisSeam 提供的導航快照（stage 的 navigation prop）。 */
export const BravaisSeamNavigation = createContext<LibraryNavigationContext>(EMPTY_NAVIGATION);

type BravaisSeamCrumbsProps = {
    layer: BravaisLayer;
    /** 面板開著時面板的名字（「列表」「目錄」「搜尋」）；當前層隨之可點（= onClosePanel）。 */
    panelLabel?: string;
    onClosePanel?: () => void;
};

const BravaisSeamCrumbs: React.FC<BravaisSeamCrumbsProps> = ({ layer, panelLabel, onClosePanel }) => {
    const { t } = useTranslation();
    const navigation = useContext(BravaisSeamNavigation);
    // 展開只對展開時的那一層有效：換層（縫的內容翻成別的層）自然收回。
    const [expandedFor, setExpandedFor] = useState<string | null>(null);
    const trailRef = useRef<HTMLSpanElement>(null);
    /** 點「…」時焦點在它上面：展開後把焦點交給展開出來的第一層。 */
    const focusRevealedRef = useRef(false);
    const expanded = expandedFor === layer.key;
    useLayoutEffect(() => {
        if (!expanded || !focusRevealedRef.current) return;
        focusRevealedRef.current = false;
        trailRef.current?.querySelector<HTMLElement>('button[data-bravais-crumb="layer"]')?.focus({ preventScroll: true });
    }, [expanded]);
    const isHomeLayer = layer.surface === 'home';
    const rootLabel = navigation.origin === 'search'
        ? t('libraryBravais.crumbSearch')
        : navigation.origin === 'player' ? t('libraryBravais.crumbPlayer') : t('libraryBravais.homeTitle');
    const crumbs = useMemo(() => {
        const built = buildBravaisCrumbs({
            rootLabel,
            depth: isHomeLayer ? 0 : navigation.depth,
            trail: navigation.trail,
            layerKey: layer.key,
            currentLabel: isHomeLayer ? layer.seam.title : layer.seam.crumb,
            panelLabel,
            expanded,
        });
        return isHomeLayer ? built.filter(crumb => crumb.kind !== 'root') : built;
    }, [expanded, isHomeLayer, layer.key, layer.seam.crumb, layer.seam.title, navigation, panelLabel, rootLabel]);
    const onPopTo = layer.onPopTo;

    /** `reveal`：展開出來的那一層的錯開延遲（只給中間層）。 */
    const renderCrumb = (crumb: BravaisCrumb, reveal?: React.CSSProperties) => {
        const className = `bravais-seam-crumb${reveal ? ' is-revealed' : ''}`;
        switch (crumb.kind) {
            case 'root':
            case 'layer':
                return onPopTo ? (
                    <button type="button" className={className} style={reveal} data-bravais-crumb={crumb.kind} data-bravais-crumb-depth={crumb.depth}
                        title={crumb.label} onClick={() => onPopTo(crumb.depth)}>
                        {crumb.label}
                    </button>
                ) : <span className={className} style={reveal} data-bravais-crumb={crumb.kind}>{crumb.label}</span>;
            case 'more':
                return crumb.hidden.length > 0 ? (
                    <button type="button" className="bravais-seam-crumb is-more" data-bravais-crumb="more"
                        aria-label={t('libraryBravais.crumbMore')} title={crumb.hidden.map(target => target.label).join(' › ')}
                        onClick={event => {
                            focusRevealedRef.current = event.currentTarget === document.activeElement;
                            setExpandedFor(layer.key);
                        }}>
                        …
                    </button>
                ) : <span className="bravais-seam-crumb is-more" data-bravais-crumb="more">…</span>;
            case 'current':
                return crumb.closesPanel && onClosePanel ? (
                    <button type="button" className="bravais-seam-crumb is-current" data-bravais-crumb="current" title={crumb.label} onClick={onClosePanel}>
                        {crumb.label}
                    </button>
                ) : <span className="bravais-seam-crumb is-current" data-bravais-crumb="current">{crumb.label}</span>;
            case 'panel':
                return <span className="bravais-seam-crumb is-panel" data-bravais-crumb="panel">{crumb.label}</span>;
            default:
                return null;
        }
    };

    let revealed = 0;
    return (
        <span ref={trailRef} className={`bravais-seam-crumb-trail${expanded ? ' is-expanded' : ''}`} data-bravais-crumbs="">
            {crumbs.map((crumb, index) => {
                // 展開出來的中間層：依次錯開 30ms 進來（分隔符跟著它）。
                const reveal = expanded && crumb.kind === 'layer';
                const style = reveal ? { animationDelay: `${(revealed++) * 30}ms` } : undefined;
                return (
                    <React.Fragment key={`${crumb.kind}:${index}`}>
                        {index > 0 && <i className={reveal ? 'is-revealed' : undefined} style={style}>›</i>}
                        {renderCrumb(crumb, style)}
                    </React.Fragment>
                );
            })}
        </span>
    );
};

export default BravaisSeamCrumbs;
