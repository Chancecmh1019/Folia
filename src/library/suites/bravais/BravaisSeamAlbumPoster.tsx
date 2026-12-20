import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronLeft, ChevronUp, ListFilter, ListPlus } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { getSizedCoverUrl } from '../../../utils/coverUrl';
import type { BravaisLayer } from './bravaisLayer';
import type { BravaisSeamActions } from './BravaisSeamContent';
import { BravaisSeamCollectionMenu, BravaisSeamCollectionMeta, BravaisSeamMetaLine, BravaisSeamStatusLine } from './BravaisSeamCollection';
import { BRAVAIS_POSTER_QUICK_CELL } from './bravaisSeamQuickCells';
import BravaisSeamAbout from './BravaisSeamAbout';
import { BravaisSeamFlipText } from './BravaisSeamFlip';
import BravaisSeamCrumbs from './BravaisSeamCrumbs';
import { openBravaisFilter } from './useBravaisSeamFilter';
import { BRAVAIS_ALBUM_COVER_PX } from './bravaisConstants';
import { resolveAlbumComposition } from './bravaisPosterComposition';
import { splitHeroWord } from './BravaisSeamPoster';
import {
    flyCoverBack,
    flyCoverToPoster,
    measureQuad,
    parkCoverBackOrigin,
    readCoverShadow,
    takeCoverFlightSource,
    takeParkedCoverBackOrigin,
    type BravaisHardShadow,
    type BravaisQuad,
} from './bravaisCoverFlight';
import './bravaisPoster.css';
import './bravaisAlbumPoster.css';
import BravaisSeamPlayScope from './BravaisSeamPlayScope';

// src/library/suites/bravais/BravaisSeamAlbumPoster.tsx
// 專輯頁的海報（完整等級下的專輯頁縫，見 bravaisSeamTarget 的 'poster'）：凝彩的視覺語言，參考稿 album.png 豎過來——
// 上半是淺色點陣紙，封面斜著貼在上面（一條膠帶、墨色硬陰影），旁邊豎排一行碎字；一道斜線網紋把紙和下半的深色塊切開；
// 色塊上是「專輯 · 年份」的小標籤、奶油色帶立體殘影的大標題（標題裡一個詞放大錯開）、強調色下劃線、「歌手 · 首數 · 時長 ·
// 流派」（帶 id 的歌手名可以點開歌手頁）、一句簡介，最下面是播放全部 / 加入佇列 / 收藏 / 「⋯ 更多」。色塊上還有一個描邊的水印大字。
// 構圖按專輯定死（bravaisPosterComposition 的 resolveAlbumComposition），顏色從封面取（bravaisPosterPalette 的專輯那套，
// 變數寫在 stage 根節點上）。縫裡原有的功能都在：返回與麵包屑、過濾當前頁、補頁進度、狀態行與重試、結果提示。
// 紙、色塊、網紋、水印這些底子不縮；傾斜時文字、封面與按鈕（bravais-poster-ui）縮排安全區。
// 入場（掛載時放一次，換專輯按 layer.key 重新掛載）：紙從整張收到斜邊、露出色塊，封面落下貼上，標題每個詞從不同方向
// 拼上來、立體殘影晚半拍，下劃線拉出，資訊與按鈕依次浮上來，膠帶最後貼上；降低動態效果時只淡入（bravaisAlbumPoster.css）。
// 從牆上點專輯開啟時，封面不是落下來，而是從被點的那張磁貼飛過來（bravaisCoverFlight）；返回時飛回去。

const WIDE = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u;
const TITLE_LINES = 3;

/** 一段字佔幾格：中日韓文字一個字一格，其餘按 0.62 格估。 */
const columnsOf = (text: string) => [...text].reduce((sum, character) => sum + (WIDE.test(character) ? 1.02 : 0.62), 0);

/** 標題字號按一行要放幾格收：標題最多折成 TITLE_LINES 行，最長的那個詞不能被折開。 */
const titleColumns = (title: string) => {
    const longestWord = Math.max(0, ...title.split(/\s+/).filter(word => !WIDE.test(word)).map(columnsOf));
    return Math.max(2, longestWord, columnsOf(title) / TITLE_LINES);
};

/** 入場（封面飛來或落下、傾斜）放完的時刻，之後海報封面不再動。 */
const COVER_SETTLE_MS = 1300;

const BravaisSeamAlbumPoster: React.FC<{ layer: BravaisLayer; actions: BravaisSeamActions }> = ({ layer, actions }) => {
    const { t } = useTranslation();
    const { seam } = layer;
    const album = seam.album;
    const collection = seam.collection;
    const title = seam.title;
    const words = useMemo(() => splitHeroWord(title), [title]);
    const hero = words.find(word => word.hero)?.text;
    const ghost = [...(hero ?? title)].slice(-1).join('');
    const composition = useMemo(() => resolveAlbumComposition(layer.key), [layer.key]);
    const fold = useMemo(() => ({ label: t('libraryBravais.seamFoldStrip'), run: () => actions.setLevel('hidden') }), [actions, t]);
    const coverUrl = album?.coverUrl ? getSizedCoverUrl(album.coverUrl, BRAVAIS_ALBUM_COVER_PX) : undefined;
    const style = {
        '--bravais-album-title-columns': titleColumns(title),
        // 海報高度的百分比寫成 cqh：紙往上延伸進出血後框變高了，百分比會跟著變，cqh 不會。
        '--bravais-album-divider-left': `${composition.divider.left}cqh`,
        '--bravais-album-divider-right': `${composition.divider.right}cqh`,
        '--bravais-album-cover-deg': `${composition.coverDeg}deg`,
        '--bravais-album-tape-x': `${composition.tape.x}%`,
        '--bravais-album-tape-deg': `${composition.tape.deg}deg`,
        '--bravais-album-underline': `${composition.underline}%`,
        '--bravais-album-hero-x': `${composition.hero.x}em`,
        '--bravais-album-hero-y': `${composition.hero.y}em`,
        '--bravais-album-hero-deg': `${composition.hero.deg}deg`,
    } as React.CSSProperties;
    const year = album?.kicker;
    // 歌手行收起時截在兩行（#1097）：只有真的截掉了才給「展開全部」按鈕。展開著時不量（不截了，量出來總是放得下）；
    // 換專輯按 layer.key 重新掛載，展開狀態隨之歸位。
    // 截掉的那幾位（中心落在兩行之下）收起時不進焦點序列：縫裡方向鍵聚焦不滾動（preventScroll），停上去就看不見了。
    // 按 offsetTop 量（歌手行自己是定位元素），不按螢幕矩形：海報傾斜著，螢幕矩形是轉過的外接框。
    const artistsRef = useRef<HTMLSpanElement>(null);
    const [artistsOpen, setArtistsOpen] = useState(false);
    const [artistsClamped, setArtistsClamped] = useState(false);
    const [artistsClippedFrom, setArtistsClippedFrom] = useState<number | null>(null);
    const albumArtists = album?.artists;
    useLayoutEffect(() => {
        const line = artistsRef.current;
        if (!line || artistsOpen) return;
        // 展開時可能在行內滾過：收起回到開頭，不然兩行裡露的是中間幾位。
        line.scrollTop = 0;
        const check = () => {
            setArtistsClamped(line.scrollHeight > line.clientHeight + 1);
            const names = [...line.querySelectorAll<HTMLElement>(':scope > .bravais-album-artist')];
            const clipped = names.findIndex(name => name.offsetTop + name.offsetHeight / 2 > line.clientHeight);
            setArtistsClippedFrom(clipped < 0 ? null : clipped);
        };
        check();
        const observer = new ResizeObserver(check);
        observer.observe(line);
        // 字型晚到會改折行，但收起的歌手行高度不變、ResizeObserver 不報：字型到齊再量一次。
        let alive = true;
        void document.fonts?.ready.then(() => {
            if (alive) check();
        });
        return () => {
            alive = false;
            observer.disconnect();
        };
    }, [albumArtists, artistsOpen]);
    /** 展開後歌手行封頂、在行內滾動：方向鍵停到行外的名字時把它滾進來（聚焦本身不滾動）。 */
    const revealFocusedArtist = (event: React.FocusEvent<HTMLSpanElement>) => {
        const line = event.currentTarget;
        const target = event.target;
        if (!artistsOpen || target === line || !(target instanceof HTMLElement)) return;
        const top = target.offsetTop;
        const bottom = top + target.offsetHeight;
        if (top < line.scrollTop) line.scrollTop = top;
        else if (bottom > line.scrollTop + line.clientHeight) line.scrollTop = bottom - line.clientHeight;
    };
    // 封面飛行（bravaisCoverFlight）：從牆上被點的那張專輯飛來時，自己的封面先藏著、落地再露出；解除安裝（返回）時飛回那一格。
    const coverRef = useRef<HTMLElement>(null);
    const flownFromRef = useRef<{ slotKey: string; cardKey: string } | null>(null);
    const [coverFlight, setCoverFlight] = useState<'pending' | 'landed' | undefined>(undefined);
    const albumCoverUrl = album?.coverUrl;
    useLayoutEffect(() => {
        const cover = coverRef.current;
        const from = takeCoverFlightSource(albumCoverUrl);
        if (cover && from) {
            flownFromRef.current = { slotKey: from.slotKey, cardKey: from.cardKey };
            setCoverFlight('pending');
            flyCoverToPoster(from, cover, () => {
                // 同步露出（不等 React 重渲染），飛行的圖下一幀才撤；落地後也不再放「落下」的入場。
                cover.setAttribute('data-flight', 'landed');
                setCoverFlight('landed');
            });
        } else {
            flownFromRef.current = takeParkedCoverBackOrigin(layer.key);
        }
        // 開發模式下 effect 會重跑一次（DOM 不動）：飛行不停，回程在 flyCoverBack 裡等到封面真的不在了才出發。
        return () => {
            const origin = flownFromRef.current;
            // 還在這張專輯上（只是縫換了樣子）：不飛，記下終點等海報回來。
            if (origin && actions.currentLayerKey?.() === layer.key) {
                parkCoverBackOrigin(layer.key, origin);
                return;
            }
            const from = coverQuadRef.current;
            const shadow = coverShadowRef.current;
            if (cover && origin && from && shadow && albumCoverUrl) flyCoverBack({ cover, from, shadow, ...origin, coverUrl: albumCoverUrl });
        };
    // 只在掛載 / 解除安裝時（換專輯按 layer.key 重新掛載）。
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);
    // 回程的起點：入場放完後量一次封面（海報這一列在專輯頁上不動），視窗尺寸變了再量。
    const coverQuadRef = useRef<BravaisQuad | null>(null);
    const coverShadowRef = useRef<BravaisHardShadow | null>(null);
    useEffect(() => {
        const measure = () => {
            if (!coverRef.current) return;
            const quad = measureQuad(coverRef.current);
            coverQuadRef.current = quad ?? coverQuadRef.current;
            coverShadowRef.current = readCoverShadow(coverRef.current, quad);
        };
        const timer = window.setTimeout(measure, COVER_SETTLE_MS);
        window.addEventListener('resize', measure);
        return () => {
            window.clearTimeout(timer);
            window.removeEventListener('resize', measure);
        };
    }, []);
    return (
        <section className="bravais-poster bravais-album-poster" style={style} aria-label={t('libraryBravaisAlbum.posterLabel')}
            data-bravais-poster data-bravais-album-poster>
            <div className="bravais-poster-ground" aria-hidden>
                <div className="bravais-album-paper" />
                <div className="bravais-album-hatch" />
                <div className="bravais-album-dots" />
                <div className="bravais-album-ghost" data-side={composition.ghostSide}>{ghost}</div>
                <div className="bravais-poster-grain" />
            </div>

            <div className="bravais-poster-ui">
                <div className="bravais-poster-top">
                    <div className="bravais-seam-crumbs">
                        {layer.onDone && (
                            <button type="button" className="bravais-seam-back" data-bravais-seam-action="back" onClick={layer.onDone}
                                aria-label={t('libraryBravais.seamBack')} title={t('libraryBravais.seamBack')}>
                                <ChevronLeft aria-hidden />
                            </button>
                        )}
                        <BravaisSeamCrumbs layer={layer} />
                    </div>
                    {seam.filter && (
                        <button type="button" className="bravais-poster-filter" data-bravais-seam-action="filter" onClick={openBravaisFilter}
                            title={seam.filter.placeholder}>
                            <ListFilter aria-hidden />{seam.filter.placeholder}
                        </button>
                    )}
                </div>

                <div className="bravais-album-stage">
                    <figure ref={coverRef} className="bravais-album-cover" data-bravais-album-cover data-flight={coverFlight}>
                        {coverUrl ? <img src={coverUrl} alt="" draggable={false} /> : <span className="bravais-album-cover-empty" />}
                        <span className="bravais-album-tape" aria-hidden />
                    </figure>
                    <div className="bravais-album-scrap" aria-hidden>
                        {title}{year ? ` · ${year}` : ''}
                    </div>
                </div>

                <div className="bravais-album-title-block">
                    {album?.kicker && <span className="bravais-album-kicker">{album.kicker}</span>}
                    <h2 className="bravais-album-title" data-bravais-seam-title data-bravais-album-title>
                        {words.map((word, index) => (
                            <span key={index} className={`bravais-album-word${word.hero ? ' is-hero' : ''}`} data-text={word.text}
                                data-space={word.text.trim() ? undefined : ''}
                                style={{ '--bravais-album-word-index': index } as React.CSSProperties}>{word.text}</span>
                        ))}
                    </h2>
                    <div className="bravais-album-underline" aria-hidden />
                </div>

                <div className="bravais-poster-bottom bravais-album-bottom">
                    <div className="bravais-album-facts" data-bravais-album-facts>
                        {album && album.artists.length > 0 && (
                            // 收起時最多兩行（bravaisAlbumPoster.css），截掉了才在後面放「展開全部」，點開後變「收起」。
                            <span ref={artistsRef} className={`bravais-album-artists${artistsOpen ? ' is-open' : ''}`} data-bravais-album-artists
                                onFocus={revealFocusedArtist}>
                                {album.artists.map((artist, index) => (
                                    <React.Fragment key={`${artist.targetId ?? ''}:${index}`}>
                                        {index > 0 && <span className="bravais-album-artist-separator" aria-hidden> / </span>}
                                        {artist.targetId !== undefined && album.onOpenArtist ? (
                                            <button type="button" className="bravais-album-artist" data-bravais-seam-action="open-artist"
                                                tabIndex={!artistsOpen && artistsClippedFrom !== null && index >= artistsClippedFrom ? -1 : undefined}
                                                onClick={() => album.onOpenArtist?.(artist)} title={t('libraryBravaisAlbum.openArtist', { name: artist.name })}>
                                                {artist.name}
                                            </button>
                                        ) : <span className="bravais-album-artist">{artist.name}</span>}
                                    </React.Fragment>
                                ))}
                            </span>
                        )}
                        {album && (artistsClamped || artistsOpen) && (
                            <button type="button" className="bravais-album-artists-toggle" data-bravais-seam-action="artists-toggle"
                                aria-expanded={artistsOpen} onClick={() => setArtistsOpen(open => !open)}>
                                {artistsOpen
                                    ? <><ChevronUp aria-hidden />{t('libraryBravaisAlbum.collapseArtists')}</>
                                    : <><ChevronDown aria-hidden />{t('libraryBravaisAlbum.expandArtists', { count: album.artists.length })}</>}
                            </button>
                        )}
                        {seam.meta && <BravaisSeamMetaLine as="span" meta={seam.meta} reload={collection?.reload} className="bravais-poster-meta" />}
                        {album?.facts.filter(fact => fact !== seam.meta).map(fact => <span key={fact} className="bravais-album-fact">{fact}</span>)}
                    </div>
                    {collection?.description && (
                        <BravaisSeamAbout data-bravais-seam-about="collection" text={collection.description} textAttribute="data-bravais-collection-description" />
                    )}
                    {collection && <BravaisSeamCollectionMeta collection={collection} />}
                    {seam.status && <BravaisSeamFlipText as="div" flipKey={seam.status} className="bravais-seam-status" data-bravais-seam-status>{seam.status}</BravaisSeamFlipText>}
                    {collection?.status && <BravaisSeamStatusLine status={collection.status} />}
                    <div className="bravais-poster-actions">
                        <BravaisSeamPlayScope seam={seam} buttonClassName="bravais-poster-button" />
                        {seam.onEnqueueScope && (
                            <button type="button" className="bravais-poster-button" data-bravais-seam-action="enqueue-scope" onClick={seam.onEnqueueScope}>
                                <ListPlus aria-hidden />{seam.scopeLabels?.enqueue ?? t('libraryBravais.enqueueAll')}
                            </button>
                        )}
                        <BravaisSeamCollectionMenu collection={collection} onOpenList={actions.openList} fold={fold} cellClassName={BRAVAIS_POSTER_QUICK_CELL} />
                    </div>
                </div>
            </div>
        </section>
    );
};

export default BravaisSeamAlbumPoster;
