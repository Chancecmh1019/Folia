import React, { useCallback, useLayoutEffect, useMemo, useRef } from 'react';
import { ChevronLeft, ListFilter, ListMusic, ListPlus } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { getSizedCoverUrl } from '../../../utils/coverUrl';
import type { BravaisItem, BravaisLayer } from './bravaisLayer';
import type { BravaisSeamActions } from './BravaisSeamContent';
import { BravaisSeamCollectionMenu, BravaisSeamCollectionMeta, BravaisSeamStatusLine } from './BravaisSeamCollection';
import { BRAVAIS_POSTER_QUICK_CELL } from './bravaisSeamQuickCells';
import BravaisSeamAbout from './BravaisSeamAbout';
import { BravaisSeamFlipText } from './BravaisSeamFlip';
import BravaisSeamCrumbs from './BravaisSeamCrumbs';
import { openBravaisFilter } from './useBravaisSeamFilter';
import { BRAVAIS_POSTER_SCRAP_COUNT, BRAVAIS_POSTER_SHAPE_RISE, posterShapeClipPath, resolvePosterComposition, risePosterPoints } from './bravaisPosterComposition';
import './bravaisPoster.css';
import BravaisSeamPlayScope from './BravaisSeamPlayScope';

// src/library/suites/bravais/BravaisSeamPoster.tsx
// 歌手頁的海報（完整等級下的歌手頁縫，仍是牆上裂開的一列、相機把它帶到視口最左邊，見 bravaisSeamTarget 的 'poster' 與 bravaisFrame 的 poster）：
// 用凝彩（Tempera）的視覺語言，構圖按歌手定死、每個歌手一幅（bravaisPosterComposition）——灰色的膠片顆粒紙底、四周壓暗；
// 定妝照去色、套在一塊大的斜切色塊裡，塊外被裁掉的部分淡淡地墊在整幅底下（往下漸隱，不壓名字與按鈕）（白色髮絲描邊 + 錯開的
// 虛影，塊裡蓋網點），像凝彩裡裝著畫面的幾何形；斜穿整幅的貫穿線、四角的取景角標、斜線填充的小方塊、「· · ·」，散落在
// 上半的兩個灰色碎字（取自熱門歌名裡放大的那個詞）；歌手名是超粗的黑體、白到灰的漸變，後面拖著錯開的立體殘影，旁邊一個
// 小詞（「歌手」）與它錯落排在一起，名字放不下時渲染後按比例縮小；熱門歌曲前三首（每首的標題裡最長的那個詞放大、帶同樣的殘影）。
// 縫裡原有的功能都還在：返回與麵包屑、過濾專輯（點了縫臨時展開成完整資訊條，與書脊上的過濾圖示同一條路）、
// 播放熱門 / 加入佇列、「⋯ 更多」（列表面板、摺疊、本地歌手的編輯），以及「關於藝術家」（簡介兩行截斷、統計附註）、
// 專輯補頁進度、載入失敗與重試這些狀態行（與完整資訊條同一套元件）。
// 底色是海報自己的（不跟縫的材質預設、透明縫、疊色與熄燈走）；畫面全是靜態的，沒有逐幀動畫。
// 變體：歌手的「全部歌曲」那一層（seam.artistSongs，#918）也畫這幅海報——大字仍是歌手名，旁邊的小詞換成「全部歌曲」，
// 熱門三首換成一個超大的歌曲總數（同樣的立體殘影），按鈕是集合頁的播放全部 / 加入佇列；構圖按這一層的 key 定，與歌手頁那幅不同。

const TOP_SONG_COUNT = 3;

/** 名字的字號按字數收：中日韓文字一個字一格，其餘按 0.62 格估。 */
const nameColumns = (name: string) => {
    const characters = [...name];
    const wide = characters.filter(character => /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u.test(character)).length;
    return Math.max(2, wide * 1.02 + (characters.length - wide) * 0.62);
};

let wordSegmenter: Intl.Segmenter | null = null;

/** 歌名拆成詞，最長的那個詞（按字素數，只看文字詞）放大，其餘原樣。 */
export const splitHeroWord = (title: string): { text: string; hero: boolean }[] => {
    wordSegmenter ??= new Intl.Segmenter(undefined, { granularity: 'word' });
    const parts = Array.from(wordSegmenter.segment(title), part => ({ text: part.segment, wordLike: Boolean(part.isWordLike) }));
    let heroIndex = -1;
    let heroLength = 0;
    parts.forEach((part, index) => {
        const length = [...part.text].length;
        if (part.wordLike && length > heroLength) {
            heroIndex = index;
            heroLength = length;
        }
    });
    // 整個標題就是一個詞：不放大（沒有對比就沒有重心）。
    if (parts.filter(part => part.wordLike).length < 2) heroIndex = -1;
    return parts.map((part, index) => ({ text: part.text, hero: index === heroIndex }));
};

const PosterSong: React.FC<{ item: BravaisItem; index: number; onPlay?: (key: string) => void }> = ({ item, index, onPlay }) => {
    const words = useMemo(() => splitHeroWord(item.title), [item.title]);
    const play = useCallback(() => onPlay?.(item.key), [item.key, onPlay]);
    return (
        <li>
            <button type="button" className="bravais-poster-song" onClick={play} disabled={!onPlay || item.unavailable}
                data-bravais-poster-song={item.key} aria-label={item.subtitle ? `${item.title} · ${item.subtitle}` : item.title}>
                <span className="bravais-poster-song-index" aria-hidden>{String(index + 1).padStart(2, '0')}</span>
                <span className="bravais-poster-song-title" aria-hidden>
                    {words.map((word, wordIndex) => (
                        <span key={wordIndex} className={word.hero ? 'is-hero' : undefined}>{word.text}</span>
                    ))}
                </span>
            </button>
        </li>
    );
};

/**
 * 碎字：熱門歌名裡放大的那個詞（沒有就取整個歌名的前兩個字），最多兩個，散在海報上半。
 * 三個詞不重複（不分大小寫）：撞了就換這首歌名裡次長的詞，都撞了再取前兩個字，還撞就不放這一個。
 */
export const scrapWords = (items: readonly BravaisItem[]) => {
    const used = new Set<string>();
    const words: string[] = [];
    for (const item of items) {
        const title = item.title.trim();
        wordSegmenter ??= new Intl.Segmenter(undefined, { granularity: 'word' });
        const titleWords = Array.from(wordSegmenter.segment(title)).filter(part => part.isWordLike).map(part => part.segment);
        // 排序是穩定的：最長的詞裡排第一的那個就是放大的那個（splitHeroWord）；整個標題只有一個詞時不放大，直接取前兩個字。
        const byLength = titleWords.length < 2 ? [] : [...titleWords].sort((a, b) => [...b].length - [...a].length);
        const word = [...byLength, [...title].slice(0, 2).join('')].find(candidate => candidate && !used.has(candidate.toLocaleLowerCase()));
        if (!word) continue;
        used.add(word.toLocaleLowerCase());
        words.push(word);
        if (words.length === BRAVAIS_POSTER_SCRAP_COUNT) break;
    }
    return words;
};

const BravaisSeamPoster: React.FC<{ layer: BravaisLayer; actions: BravaisSeamActions }> = ({ layer, actions }) => {
    const { t } = useTranslation();
    const { seam } = layer;
    const artist = seam.artist;
    const artistSongs = seam.artistSongs;
    const name = artistSongs?.name ?? seam.title;
    const coverUrl = artistSongs ? artistSongs.coverUrl : artist?.coverUrl;
    // 名字旁邊的小詞：歌手頁是「歌手」，「全部歌曲」那一層換成「全部歌曲」（更寬，大字要跟著重新量）。
    const kicker = artistSongs ? t('artistGrid.allSongs') : t('libraryBravais.kind.artist');
    const topSongs = useMemo(
        () => layer.items.filter(item => item.kind === 'track').slice(0, TOP_SONG_COUNT),
        [layer.items],
    );
    const scraps = useMemo(() => scrapWords(topSongs), [topSongs]);
    // 構圖按層的 key（含歌手 id）定死：同一個歌手每次都是同一幅（bravaisPosterComposition）。
    const composition = useMemo(() => resolvePosterComposition(layer.key), [layer.key]);
    const clipPath = posterShapeClipPath(composition.shape);
    const fold = useMemo(() => ({ label: t('libraryBravais.seamFoldStrip'), run: () => actions.setLevel('hidden') }), [actions, t]);
    const style = { '--bravais-poster-name-columns': nameColumns(name) } as React.CSSProperties;
    // 字號按字數估（nameColumns），估不準的（字型比預想的寬、前面的小詞更長）渲染後再量一次：放不下就按比例縮小。
    const titleRef = useRef<HTMLDivElement>(null);
    useLayoutEffect(() => {
        const title = titleRef.current;
        const heading = title?.querySelector<HTMLElement>('.bravais-poster-name');
        const kicker = title?.querySelector<HTMLElement>('.bravais-poster-kicker');
        if (!title || !heading) return;
        const fit = () => {
            heading.style.removeProperty('--bravais-poster-name-fit');
            const box = getComputedStyle(title);
            // 立體殘影往右下多出約 0.1em（--bravais-poster-extrude 最後一層）。
            const extrude = parseFloat(getComputedStyle(heading).fontSize) * 0.1;
            const room = title.clientWidth - parseFloat(box.paddingLeft) - parseFloat(box.paddingRight)
                - (kicker?.offsetWidth ?? 0) - (parseFloat(box.columnGap) || 0) - extrude;
            const need = heading.scrollWidth;
            if (room > 0 && need > room) heading.style.setProperty('--bravais-poster-name-fit', (room / need).toFixed(4));
        };
        fit();
        const observer = new ResizeObserver(fit);
        observer.observe(title);
        let alive = true;
        void document.fonts?.ready.then(() => { if (alive) fit(); });
        return () => {
            alive = false;
            observer.disconnect();
        };
    // 小詞也算：從歌手頁進「全部歌曲」時海報例項被複用、名字不變，只有小詞變寬。
    }, [kicker, name]);
    return (
        <section className="bravais-poster" style={style} aria-label={t('libraryBravaisArtist.posterLabel')} data-bravais-poster>
            <div className="bravais-poster-ground" aria-hidden>
                {/* 色塊外被裁掉的那部分定妝照：同一張照片、同樣對齊，淡淡地墊在整幅底下、往下漸隱（色塊裡那張是實的）。
                    與塊裡同一個地址，不多下載一張。 */}
                {coverUrl && (
                    <div className="bravais-poster-backdrop" data-bravais-poster-backdrop>
                        <img src={getSizedCoverUrl(coverUrl, 1024)} alt="" draggable={false} decoding="async" />
                    </div>
                )}
                {/* 裝著定妝照的斜切色塊：先畫錯開的虛影，再畫塊本身（照片 + 網點 + 白色描邊）。 */}
                <div className="bravais-poster-shape-ghost" style={{ clipPath, transform: `translate(${composition.ghost.x}px, ${composition.ghost.y}px)` }} />
                <div className="bravais-poster-shape" style={{ clipPath }}>
                    {coverUrl && (
                        <div className="bravais-poster-portrait" data-bravais-poster-portrait>
                            <img src={getSizedCoverUrl(coverUrl, 1024)} alt="" draggable={false} decoding="async" />
                        </div>
                    )}
                </div>
                {composition.shape.kind === 'polygon' ? (
                    <svg className="bravais-poster-shape-edge" viewBox={`0 ${-BRAVAIS_POSTER_SHAPE_RISE} 100 ${100 + BRAVAIS_POSTER_SHAPE_RISE}`} preserveAspectRatio="none">
                        <polygon points={risePosterPoints(composition.shape.points).map(([x, y]) => `${x},${y}`).join(' ')} />
                    </svg>
                ) : (
                    <div className="bravais-poster-shape-ring" style={{ left: `${composition.shape.cx}%`, top: `${composition.shape.cy}%` }} />
                )}
                <div className="bravais-poster-grain" />
                {composition.through.map((line, index) => (
                    <i key={index} className={`bravais-poster-through is-${index}`} style={{ top: `${line.y}%`, transform: `rotate(${line.deg}deg)` }} />
                ))}
                <div className="bravais-poster-corners"><i className="is-tl" /><i className="is-tr" /><i className="is-bl" /><i className="is-br" /></div>
                <div className="bravais-poster-finder"><i className="is-l" /><i className="is-r" /></div>
                <div className="bravais-poster-hatch" data-side={composition.hatch.side} style={{ top: `${composition.hatch.y}%` }}><i /><i /></div>
                <div className="bravais-poster-dots" style={{ left: `${composition.dots.x}%`, top: `${composition.dots.y}%` }}>· · ·</div>
                {scraps.map((word, index) => {
                    const scrap = composition.scraps[index];
                    if (!scrap) return null;
                    return (
                        <span key={index} className="bravais-poster-scrap" style={{
                            left: `${scrap.x}%`,
                            top: `${scrap.y}%`,
                            fontSize: `min(${Math.round(scrap.size * 8.75)}px, ${scrap.size.toFixed(2)}cqh)`,
                            transform: `rotate(${scrap.deg.toFixed(1)}deg)`,
                            opacity: scrap.opacity,
                        }}>{word}</span>
                    );
                })}
            </div>

            {/* 文字與按鈕：傾斜時整塊縮排安全區（四個角不轉出螢幕）；上面的色塊、顆粒與細線不縮，轉出去也無妨。 */}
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

                <div className="bravais-poster-title" ref={titleRef}>
                    {/* 小詞與大字錯落排在一起（凝彩一行裡一個放大的 hero 詞、其餘壓小）。 */}
                    <span className="bravais-poster-kicker" aria-hidden>{kicker}</span>
                    <h2 className="bravais-poster-name" data-bravais-poster-name data-bravais-seam-title data-text={name}>{name}</h2>
                </div>

                <div className="bravais-poster-bottom">
                    {/* 統計已是「關於藝術家」的附註：相同時後設資料行不重複（過濾中是匹配數，照常顯示）。 */}
                    {/* 全部歌曲的變體：曲目數就是下面那個大數字，後設資料行不重複。 */}
                    {seam.meta && !artistSongs && !(artist?.stats && artist.stats === seam.meta) && (
                        <BravaisSeamFlipText as="div" flipKey={seam.meta} className="bravais-poster-meta">{seam.meta}</BravaisSeamFlipText>
                    )}
                    {artist && (artist.description || artist.stats) && (
                        <BravaisSeamAbout data-bravais-seam-artist text={artist.description} textAttribute="data-bravais-artist-bio"
                            note={artist.stats} noteAttribute="data-bravais-artist-stats" />
                    )}
                    {seam.collection && <BravaisSeamCollectionMeta collection={seam.collection} />}
                    {seam.status && <BravaisSeamFlipText as="div" flipKey={seam.status} className="bravais-seam-status" data-bravais-seam-status>{seam.status}</BravaisSeamFlipText>}
                    {seam.collection?.status && <BravaisSeamStatusLine status={seam.collection.status} />}
                    {artistSongs && artistSongs.trackCount > 0 && (
                        <div className="bravais-poster-count" data-bravais-poster-count>
                            <span className="bravais-poster-count-number" data-text={String(artistSongs.trackCount)}>{artistSongs.trackCount}</span>
                            <span className="bravais-poster-count-unit">{t('libraryBravaisArtist.allSongsCountUnit', { count: artistSongs.trackCount })}</span>
                        </div>
                    )}
                    {!artistSongs && topSongs.length > 0 && (
                        <ol className="bravais-poster-songs" aria-label={t('libraryBravaisArtist.posterTopSongs')}>
                            {topSongs.map((item, index) => <PosterSong key={item.key} item={item} index={index} onPlay={layer.onPlayItem} />)}
                        </ol>
                    )}
                    <div className="bravais-poster-actions">
                        <BravaisSeamPlayScope seam={seam} buttonClassName="bravais-poster-button" />
                        {seam.onEnqueueScope && (
                            <button type="button" className="bravais-poster-button" data-bravais-seam-action="enqueue-scope" onClick={seam.onEnqueueScope}>
                                <ListPlus aria-hidden />{seam.scopeLabels?.enqueue ?? t('libraryBravais.enqueueAll')}
                            </button>
                        )}
                        {seam.onOpenAllSongs && (
                            <button type="button" className="bravais-poster-button" data-bravais-seam-action="open-all-songs" onClick={seam.onOpenAllSongs}>
                                <ListMusic aria-hidden />{t('artistGrid.allSongs')}
                            </button>
                        )}
                        <BravaisSeamCollectionMenu collection={seam.collection} onOpenList={actions.openList} fold={fold} cellClassName={BRAVAIS_POSTER_QUICK_CELL} />
                    </div>
                </div>
            </div>
        </section>
    );
};

export default BravaisSeamPoster;
