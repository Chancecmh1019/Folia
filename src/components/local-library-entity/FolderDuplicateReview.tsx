import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { LocalSong } from '../../types';
import { findLocalDuplicateReviewGroups } from '../../utils/localLibraryDuplicateReview';

const LIMIT = 25;
const MAX_VISIBLE_TRACKS = 10;
const copy = {
    en: ['Review possible duplicates', 'Matches are suggestions based on embedded title, artist and duration. They may be different editions. No files are deleted or moved.', 'No possible duplicates in this folder.', 'Showing groups:', 'Tracks in this group:', 'Open metadata editor'],
    'zh-TW': ['檢視疑似重複曲目', '依內嵌曲名、歌手與長度找出候選，可能是不同發行版本。不會刪除或移動檔案。', '這個資料夾沒有疑似重複曲目。', '顯示組數：', '本組曲目數：', '開啟中繼資料編輯器'],
    'zh-CN': ['查看疑似重复曲目', '根据内嵌曲名、歌手和时长找出候选，可能是不同发行版本。不会删除或移动文件。', '此文件夹没有疑似重复曲目。', '显示组数：', '本组曲目数：', '打开元数据编辑器'],
    ja: ['重複の可能性がある曲を確認', '埋め込み曲名、アーティスト、再生時間から候補を表示します。別の版の場合もあります。ファイルは削除・移動しません。', 'このフォルダーに重複候補はありません。', '表示グループ数：', 'このグループの曲数：', 'メタデータエディターを開く'],
    ko: ['중복 가능성이 있는 곡 검토', '내장 곡 제목, 아티스트, 재생 길이로 찾은 후보입니다. 다른 판본일 수 있습니다. 파일을 삭제하거나 이동하지 않습니다.', '이 폴더에 중복 후보가 없습니다.', '표시 그룹 수:', '이 그룹의 곡 수:', '메타데이터 편집기 열기'],
};

export function FolderDuplicateReview({ songs, onEdit }: { songs: LocalSong[]; onEdit: (song: LocalSong) => void }) {
    const { i18n } = useTranslation();
    const [open, setOpen] = useState(false);
    const lang = (i18n?.resolvedLanguage ?? i18n?.language ?? 'en') as keyof typeof copy;
    const [heading, notice, empty, count, tracks, edit] = copy[lang] ?? copy.en;
    const groups = useMemo(() => open ? findLocalDuplicateReviewGroups(songs) : [], [open, songs]);
    const [page, setPage] = useState(0);
    const [trackPages, setTrackPages] = useState<Record<string, number>>({});
    const shownPage = Math.min(page, Math.max(0, Math.ceil(groups.length / LIMIT) - 1));
    const visible = groups.slice(shownPage * LIMIT, (shownPage + 1) * LIMIT);
    return <details className="mb-4 rounded-xl border border-current/15 p-3" onToggle={event => setOpen(event.currentTarget.open)}>
        <summary className="cursor-pointer text-sm font-semibold">{heading}</summary>
        <p className="my-2 text-xs opacity-75">{notice}</p>
        {!groups.length && <p role="status" className="text-xs">{empty}</p>}
        {groups.length > 0 && <div className="mb-2 flex flex-wrap gap-2 text-xs">
            <span>{count} {shownPage * LIMIT + 1}–{shownPage * LIMIT + visible.length} / {groups.length}</span>
            {shownPage > 0 && <button type="button" className="rounded border border-current/20 px-2" onClick={() => setPage(shownPage - 1)}>‹ {shownPage}</button>}
            {(shownPage + 1) * LIMIT < groups.length && <button type="button" className="rounded border border-current/20 px-2" onClick={() => setPage(shownPage + 1)}>{shownPage + 2} ›</button>}
        </div>}
        <ul className="space-y-2">
            {visible.map(group => {
                const trackPage = Math.min(trackPages[group.id] ?? 0, Math.ceil(group.tracks.length / MAX_VISIBLE_TRACKS) - 1);
                const trackStart = trackPage * MAX_VISIBLE_TRACKS;
                const setTrackPage = (next: number) => setTrackPages(previous => ({ ...previous, [group.id]: next }));
                return <li key={group.id} className="rounded-lg border border-current/15 p-2 text-xs">
                    <details>
                        <summary className="cursor-pointer font-semibold">{group.tracks[0].importedMetadata.title} · {group.tracks[0].importedMetadata.artistNames.join(', ')} · {tracks} {group.tracks.length}</summary>
                        <ul className="max-h-56 space-y-1 overflow-auto pt-1">
                            {group.tracks.slice(trackStart, trackStart + MAX_VISIBLE_TRACKS).map(song => <li key={song.id}>
                                <button type="button" className="w-full rounded px-2 py-1 text-left hover:bg-current/10 focus-visible:outline"
                                    aria-label={`${edit}: ${song.filePath}`} onClick={() => onEdit(song)}>
                                    <span className="block break-all">{song.filePath}</span>
                                    <span className="opacity-70">{song.importedMetadata.albumName || '—'} · {(song.duration / 1000).toFixed(1)} s</span>
                                </button>
                            </li>)}
                        </ul>
                        {group.tracks.length > MAX_VISIBLE_TRACKS && <div className="mt-1 flex items-center gap-2">
                            <span>{tracks} {trackStart + 1}–{Math.min(trackStart + MAX_VISIBLE_TRACKS, group.tracks.length)} / {group.tracks.length}</span>
                            {trackPage > 0 && <button type="button" className="rounded border border-current/20 px-2" onClick={() => setTrackPage(trackPage - 1)}>‹ {trackPage}</button>}
                            {trackStart + MAX_VISIBLE_TRACKS < group.tracks.length && <button type="button" className="rounded border border-current/20 px-2" onClick={() => setTrackPage(trackPage + 1)}>{trackPage + 2} ›</button>}
                        </div>}
                    </details>
                </li>;
            })}
        </ul>
    </details>;
}
