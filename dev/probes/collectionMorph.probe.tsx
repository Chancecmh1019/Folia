import React from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { CollectionMorphOverlay } from '../../src/library/suites/grid/transitions/CollectionMorphOverlay';
import { planForOpening, useCollectionMorphStore, useMorphPageExit } from '../../src/library/suites/grid/transitions/collectionMorphStore';
import { cardOf, probeCentredCard } from '../../src/library/suites/grid/transitions/morphProbes';
import ActiveGridMarker from '../../src/library/suites/grid/shared/ActiveGridMarker';
import {
    ARTIST_INTRO_ATTR,
    CARD_TITLE_ATTR,
    GRID3D_CARD_INDEX_ATTR,
    GRID_CARD_ITEM_ID_ATTR,
    MORPH_FRAME_ATTR,
    MORPH_SOURCE_ATTR,
    MORPH_TARGET_ATTR,
} from '../../src/library/suites/grid/transitions/gridMorphContract';
import { useReducedMotionFor } from '../../src/hooks/useReducedMotionFor';
import { useCollectionNavigationStore } from '../../src/stores/useCollectionNavigationStore';
import { useMotionSettingsStore } from '../../src/stores/useMotionSettingsStore';
import type { GridViewCollectionDescriptor } from '../../src/components/app/home/gridViewCollectionAdapters';
import type { ProbeDefinition } from './definition';
// dev/probes/collectionMorph.probe.tsx

/**
 * 歌單展開的「移形換影」轉場。掛的是真的 store、真的測量、真的 overlay；首頁、詳情頁和
 * 宿主的三個動作（開啟、壓棧、返回）是手寫的，做的事和 GridViewOverlayHost / GridView 一樣：
 * 開啟之前先提交入場計劃，詳情頁在第一次渲染就放出替身卡，返回之前先量好中間那張卡，
 * 離開的那一頁像真的那樣先淡出再解除安裝。
 *
 * 要看的：
 * 1. 被點的卡片（外框、封面、標題）飛到詳情頁的替身卡上：第一幀就在卡片的位置，一路只動
 *    transform，落點和替身卡重合；
 * 2. 落點取的是**活動**那一頁的：這裡另放一個「正在退出的舊頁」，它沒有
 *    data-folia-active-grid，卻有自己的落點標記，而且排在前面；
 * 3. 曲目晚到時替身卡一直留著，到了才換成真正的卡片，中途不再飛第二次；
 * 4. 返回時中間那張卡飛回被點的卡，這一頁其餘的卡片向外散開；歌手頁（圓形）來回都收成圓；
 * 5. 降級時完全不出現，飛行途中撥上開關也立刻收掉。
 */

const cover = (label: string, color: string, width = 200, height = 200) => `data:image/svg+xml,${encodeURIComponent(`
<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <rect width="${width}" height="${height}" fill="${color}"/>
  <text x="${width / 2}" y="${height / 2 + 10}" font-size="34" text-anchor="middle" fill="#fff">${label}</text>
</svg>`)}`;

const HOME_COVER = cover('home', '#3b5bdb');
const WIDE_COVER = cover('wide', '#e8590c', 320, 180);
const DETAIL_COVER = cover('detail', '#2f9e44');
const OTHER_COVER = cover('other', '#495057');
const STALE_COVER = cover('stale', '#c92a2a');
const AVATAR_COVER = cover('avatar', '#7048e8');

const collectionOf = (type: 'playlist' | 'artist') => ({
    source: 'navidrome',
    type,
    id: `probe-${type}`,
    name: type === 'artist' ? 'Probe Artist' : 'Probe Playlist',
}) as unknown as GridViewCollectionDescriptor;

const fill = { position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' } as React.CSSProperties;
// A card's frame: 12px (a border of 1 and 11 of padding) around a 200px cover, so that a frame at
// 608 / 408 has its cover at 620 / 420.
const frame = {
    position: 'absolute', width: 224, padding: 11, boxSizing: 'border-box', borderRadius: 14,
    background: '#27272a', border: '1px solid rgba(255, 255, 255, 0.08)', boxShadow: '0 10px 24px rgba(0, 0, 0, 0.35)',
} as React.CSSProperties;
const coverBox = { position: 'relative', width: 200, height: 200, borderRadius: 8, overflow: 'hidden' } as React.CSSProperties;
const titleLine = { marginTop: 8, height: 20, fontSize: 14, fontWeight: 700, lineHeight: '20px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' } as React.CSSProperties;

// The other cards of the playlist's page, around the centred one.
const OTHERS = [{ id: 'b-1', left: 328, top: 408 }, { id: 'b-2', left: 888, top: 408 }, { id: 'b-3', left: 608, top: 120 }, { id: 'b-4', left: 888, top: 700 }];

/** The playlist's page, as GridView does it: a stand-in from the first render when a card flies
 * to it, the cards when the tracks have come. */
const PlaylistPage: React.FC<{ tracksAfterMs: number; onPush: () => void }> = ({ tracksAfterMs, onPush }) => {
    const plan = useCollectionMorphStore(state => state.plan);
    const pageExit = useMorphPageExit();
    const [standIn, setStandIn] = React.useState(() => (plan?.kind === 'morph' ? { coverUrl: plan.coverUrl ?? null, title: plan.title ?? null } : null));
    const [hasTracks, setHasTracks] = React.useState(false);
    React.useEffect(() => {
        const timer = setTimeout(() => setHasTracks(true), tracksAfterMs);
        return () => clearTimeout(timer);
    }, [tracksAfterMs]);
    React.useEffect(() => {
        if (standIn && !plan && hasTracks) setStandIn(null);
    }, [hasTracks, plan, standIn]);
    return (
        <motion.div data-probe-detail-grid initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={pageExit} style={{ position: 'fixed', inset: 0 }}>
            <ActiveGridMarker />
            {hasTracks && (
                <>
                    <div {...{ [GRID_CARD_ITEM_ID_ATTR]: 'a-1' }} data-probe-detail-card onClick={onPush} style={{ position: 'absolute', left: 608, top: 408, cursor: 'pointer' }}>
                        <div {...{ [MORPH_FRAME_ATTR]: '' }} style={{ ...frame, position: 'relative' }}>
                            <div style={coverBox}>
                                <img src={DETAIL_COVER} alt="" style={fill} data-probe-detail-cover />
                            </div>
                            <div {...{ [CARD_TITLE_ATTR]: '' }} style={titleLine}>Detail Song</div>
                        </div>
                    </div>
                    {OTHERS.map(other => (
                        <div key={other.id} {...{ [GRID_CARD_ITEM_ID_ATTR]: other.id }} data-probe-other-card={other.id} style={{ position: 'absolute', left: other.left, top: other.top }}>
                            <div {...{ [MORPH_FRAME_ATTR]: '' }} style={{ ...frame, position: 'relative' }}>
                                <div style={coverBox}><img src={OTHER_COVER} alt="" style={fill} /></div>
                                <div {...{ [CARD_TITLE_ATTR]: '' }} style={titleLine}>Other Song</div>
                            </div>
                        </div>
                    ))}
                </>
            )}
            {standIn && (
                <div data-probe-stand-in {...{ [MORPH_FRAME_ATTR]: '' }} style={{ ...frame, left: 608, top: 408, pointerEvents: 'none' }}>
                    <div {...{ [MORPH_TARGET_ATTR]: '' }} style={coverBox}>
                        {standIn.coverUrl && <img src={standIn.coverUrl} alt="" style={fill} data-probe-stand-in-cover />}
                    </div>
                    <div {...{ [CARD_TITLE_ATTR]: '' }} data-probe-stand-in-title style={titleLine}>{standIn.title ?? 'Probe Playlist'}</div>
                </div>
            )}
        </motion.div>
    );
};

/** The artist's page, as ArtistGridView does it: the round picture is where a card lands, and
 * it is not on the page until the artist has been read. */
const ArtistPage: React.FC<{ pictureAfterMs: number }> = ({ pictureAfterMs }) => {
    const pageExit = useMorphPageExit();
    const [isRead, setIsRead] = React.useState(false);
    React.useEffect(() => {
        const timer = setTimeout(() => setIsRead(true), pictureAfterMs);
        return () => clearTimeout(timer);
    }, [pictureAfterMs]);
    return (
        <motion.div data-probe-artist-grid initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={pageExit} style={{ position: 'fixed', inset: 0 }}>
            <ActiveGridMarker />
            {isRead && (
                <div {...{ [ARTIST_INTRO_ATTR]: 'avatar' }} style={{ position: 'absolute', left: 600, top: 430 }}>
                    <div
                        {...{ [MORPH_TARGET_ATTR]: '' }}
                        data-probe-artist-avatar
                        style={{ width: 240, height: 240, borderRadius: '50%', overflow: 'hidden', border: '4px solid rgba(255,255,255,0.1)', boxSizing: 'border-box' }}
                    >
                        <img src={AVATAR_COVER} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
                    </div>
                </div>
            )}
        </motion.div>
    );
};

const CollectionMorphProbe: React.FC = () => {
    const snapshot = useCollectionNavigationStore(state => state.snapshot);
    const plan = useCollectionMorphStore(state => state.plan);
    const morphEnabled = !useReducedMotionFor('collectionMorph');
    // 目標頁面：歌單（替身卡落點）還是歌手（圓形頭像落點）。
    const [destination, setDestination] = React.useState<'playlist' | 'artist'>('playlist');
    // 「上一頁」：退出動畫期間它還在 DOM 裡，帶著自己的落點標記。
    const [withStalePage, setWithStalePage] = React.useState(true);
    // 曲目多久之后到。
    const [tracksAfterMs, setTracksAfterMs] = React.useState(60);
    const active = snapshot?.stack[snapshot.stack.length - 1] ?? null;

    // What GridViewOverlayHost does: the plan before the navigation.
    const open = () => {
        const next = planForOpening();
        if (morphEnabled && next.kind === 'morph') useCollectionMorphStore.getState().commitPlan(next, 1);
        useCollectionNavigationStore.getState().openRoot(collectionOf(destination), 'home');
    };
    const push = () => {
        if (morphEnabled) useCollectionMorphStore.getState().commitPlan(planForOpening(), 2);
        useCollectionNavigationStore.getState().push(collectionOf('artist'));
    };
    // The card at the middle is measured while the page is there; the navigation moves a
    // moment later, as it does through the browser's history.
    const back = () => {
        const navigation = useCollectionNavigationStore.getState();
        const stack = navigation.snapshot?.stack ?? [];
        const centred = morphEnabled ? probeCentredCard() : null;
        if (centred) {
            if (stack.length <= 1) useCollectionMorphStore.getState().armExit(cardOf(centred));
            else useCollectionMorphStore.getState().armNestedExit(cardOf(centred));
        }
        setTimeout(() => {
            if (stack.length > 1 && navigation.snapshot) navigation.restore({ ...navigation.snapshot, stack: stack.slice(0, -1) });
            else navigation.clear();
        }, 20);
    };
    const reset = () => {
        useCollectionMorphStore.getState().clear();
        useCollectionNavigationStore.getState().clear();
    };

    const buttonClass = 'rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-semibold text-zinc-200 hover:bg-white/10';

    return (
        <div
            className="min-h-screen bg-zinc-900 p-8 text-zinc-200"
            style={{ ['--bg-color' as string]: '#18181b', ['--text-primary' as string]: '#fafafa' }}
        >
            <div className="relative z-[200] flex flex-wrap gap-2">
                <button type="button" data-probe-action="back" className={buttonClass} onClick={back}>返回（先量卡片，再改導航）</button>
                <button type="button" data-probe-action="close-navigation" className={buttonClass} onClick={() => useCollectionNavigationStore.getState().clear()}>
                    通過歷史返回關閉（不經過宿主）
                </button>
                <button type="button" data-probe-action="close" className={buttonClass} onClick={reset}>清空導航與計劃</button>
                <button type="button" data-probe-action="destination" className={buttonClass} onClick={() => { reset(); setDestination(current => (current === 'artist' ? 'playlist' : 'artist')); }}>
                    目標：{destination === 'artist' ? '歌手頁（圓形頭像）' : '歌單（替身卡）'}
                </button>
                <button type="button" data-probe-action="slow-tracks" className={buttonClass} onClick={() => { reset(); setTracksAfterMs(current => (current === 60 ? 1500 : 60)); }}>
                    曲目：{tracksAfterMs} ms 后到
                </button>
                <button type="button" data-probe-action="toggle-stale" className={buttonClass} onClick={() => setWithStalePage(value => !value)}>
                    舊頁：{withStalePage ? '在 DOM 里' : '已解除安裝'}
                </button>
                <button type="button" data-probe-action="reduce" className={buttonClass} onClick={() => useMotionSettingsStore.getState().handleToggleReducedMotionSurface('collectionMorph', true)}>
                    強制降級
                </button>
            </div>
            <p className="relative z-[200] mt-3 text-xs text-zinc-400">
                點下面的卡片開始。計劃：
                <span data-probe-plan={plan?.kind ?? 'none'}>{plan?.kind ?? 'none'}</span>
                {' · '}轉場啟用：<span data-probe-enabled={String(morphEnabled)}>{String(morphEnabled)}</span>
                {' · '}層數：<span data-probe-depth={snapshot?.stack.length ?? 0}>{snapshot?.stack.length ?? 0}</span>
                {' · '}目標：<span data-probe-destination={destination}>{destination}</span>
            </p>

            {/* 首頁。真實首頁在詳情頁開啟後過一會兒才 visibility: hidden（仍然可測量），這裡照做。 */}
            <div style={{ visibility: snapshot ? 'hidden' : 'visible', transition: `visibility 0s linear ${snapshot ? 0.45 : 0}s` }}>
                {/* 首頁滑條那樣的卡片：外框裡一張封面、一行標題。 */}
                <div {...{ [GRID3D_CARD_INDEX_ATTR]: '2' }} data-probe-home-card onClick={open} style={{ position: 'fixed', left: 40, top: 300, cursor: 'pointer' }}>
                    <div {...{ [MORPH_FRAME_ATTR]: '' }} data-probe-home-frame style={{ ...frame, position: 'relative' }}>
                        <div style={{ ...coverBox, borderRadius: 12 }}>
                            <img src={HOME_COVER} alt="" style={fill} />
                        </div>
                        <div {...{ [CARD_TITLE_ATTR]: '' }} data-probe-home-title style={{ ...titleLine, fontSize: 16 }}>Home Playlist</div>
                    </div>
                </div>
                {/* 探索頁那樣的卡片：寬圖，沒有外框，自己報名字。 */}
                <div {...{ [MORPH_SOURCE_ATTR]: 'playlist:wide' }} data-probe-wide-card onClick={open} style={{ position: 'fixed', left: 40, top: 640, width: 288, cursor: 'pointer' }}>
                    <div style={{ position: 'relative', width: 288, height: 162, borderRadius: 16, overflow: 'hidden' }}>
                        <img src={WIDE_COVER} alt="" style={fill} />
                    </div>
                    <div {...{ [CARD_TITLE_ATTR]: '' }} style={titleLine}>Wide Playlist</div>
                </div>
            </div>

            {/* 正在退出的舊頁：刻意不帶 data-folia-active-grid，排在活動頁之前，帶著自己的落點。 */}
            {active && withStalePage && (
                <div style={{ position: 'fixed', inset: 0, pointerEvents: 'none' }}>
                    <div {...{ [MORPH_TARGET_ATTR]: '' }} data-probe-stale-target style={{ position: 'absolute', left: 1000, top: 120, width: 120, height: 120, overflow: 'hidden' }}>
                        <img src={STALE_COVER} alt="" style={fill} />
                    </div>
                </div>
            )}

            <AnimatePresence initial={false}>
                {active && (active.type === 'artist'
                    ? <ArtistPage key={active.id} pictureAfterMs={tracksAfterMs === 60 ? 150 : 5000} />
                    : <PlaylistPage key={`${active.id}-${snapshot?.stack.length}`} tracksAfterMs={tracksAfterMs} onPush={push} />)}
            </AnimatePresence>

            <CollectionMorphOverlay enabled={morphEnabled} />
        </div>
    );
};

const definition: ProbeDefinition = {
    id: 'collectionMorph',
    title: '歌單展開的移形換影轉場',
    description: '被點的卡片（外框、封面、標題）→ 詳情頁替身卡（含歌手圓形頭像落點）、返回時其餘卡片散開、活動頁限定、曲目晚到與降級。',
    Component: CollectionMorphProbe,
};

export default definition;
