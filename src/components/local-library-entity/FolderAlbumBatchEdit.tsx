import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { MAX_ALBUM_BATCH, applyAlbumBatch, previewAlbumBatch, undoAlbumBatch, type AlbumBatchPreview, type AlbumBatchReceipt } from '../../services/localLibraryAlbumBatch';
import { applyArtistBatch, previewArtistBatch, undoArtistBatch, type ArtistBatchPreview, type ArtistBatchReceipt } from '../../services/localLibraryArtistBatch';

const FIELD_COPY = {
    en: ['Batch edit metadata', 'Field', 'Album', 'Artists', 'Artist credit', 'Add credit', 'Remove credit', 'Artist credits updated.', 'Original artist credits restored.', 'This replaces the selected tracks’ artist credits in the order shown.'],
    'zh-TW': ['批次編輯中繼資料', '欄位', '專輯', '歌手', '歌手署名', '新增署名', '移除署名', '已更新歌手署名。', '已復原原本的歌手署名。', '所選曲目的歌手署名將依畫面上的順序取代。'],
    'zh-CN': ['批量编辑元数据', '字段', '专辑', '歌手', '歌手署名', '新增署名', '移除署名', '已更新歌手署名。', '已恢复原有的歌手署名。', '所选曲目的歌手署名将按当前顺序替换。'],
    ja: ['メタデータを一括編集', '項目', 'アルバム', 'アーティスト', 'アーティスト表記', '表記を追加', '表記を削除', 'アーティスト表記を更新しました。', '元のアーティスト表記に戻しました。', '選択した曲のアーティスト表記を表示順に置き換えます。'],
    ko: ['메타데이터 일괄 편집', '항목', '앨범', '아티스트', '아티스트 크레딧', '크레딧 추가', '크레딧 삭제', '아티스트 크레딧을 변경했습니다.', '이전 아티스트 크레딧을 복원했습니다.', '선택한 곡의 아티스트 크레딧을 표시된 순서대로 바꿉니다.'],
};

type BatchPreview = { kind: 'album'; data: AlbumBatchPreview } | { kind: 'artist'; data: ArtistBatchPreview };
type BatchReceipt = { kind: 'album'; data: AlbumBatchReceipt } | { kind: 'artist'; data: ArtistBatchReceipt };


const COPY = {
    en: ['Edit selected albums', 'Album name', 'Review changes', 'Apply to Folia library', 'Undo last batch edit', 'Only the library changes. Audio files and embedded tags are not modified.', 'No selected tracks need changing.', 'The batch could not be completed. Review the entered values and selected tracks.', 'Album assignments updated.', 'Original album assignments restored.', 'Select up to 100 tracks.'],
    'zh-TW': ['批次編輯專輯', '專輯名稱', '檢視變更', '套用到 Folia 曲庫', '復原上次批次編輯', '只更新曲庫，不修改音訊檔或內嵌標籤。', '所選曲目不需要變更。', '無法完成這批操作，請重新檢視輸入值與所選曲目。', '已更新專輯歸屬。', '已復原原本的專輯歸屬。', '一次最多選取 100 首曲目。'],
    'zh-CN': ['批量编辑专辑', '专辑名称', '查看变更', '应用到 Folia 曲库', '撤销上次批量编辑', '只更新曲库，不修改音频文件或内嵌标签。', '所选曲目不需要变更。', '无法完成本批操作，请重新检查输入值和所选曲目。', '已更新专辑归属。', '已恢复原有的专辑归属。', '一次最多选择 100 首曲目。'],
    ja: ['選択した曲のアルバムを一括編集', 'アルバム名', '変更を確認', 'Folia ライブラリに適用', '直前の一括編集を元に戻す', '変更はライブラリにのみ適用されます。音声ファイルや埋め込みタグは変更されません。', '変更が必要な曲はありません。', '操作を完了できませんでした。入力した値と選択した曲を確認してください。', 'アルバムの割り当てを更新しました。', '元のアルバムの割り当てに戻しました。', '一度に選択できるのは100曲までです。'],
    ko: ['선택한 곡의 앨범 일괄 편집', '앨범 이름', '변경 내용 검토', 'Folia 보관함에 적용', '마지막 일괄 편집 실행 취소', '보관함만 변경됩니다. 오디오 파일과 내장 태그는 변경되지 않습니다.', '변경할 곡이 없습니다.', '일괄 작업을 완료하지 못했습니다. 입력값과 선택한 곡을 확인하세요.', '앨범 배정을 변경했습니다.', '이전 앨범 배정을 복원했습니다.', '한 번에 최대 100곡을 선택할 수 있습니다.'],
};

export function FolderAlbumBatchEdit({ selectedIds, locked, onBusy, onChanged }: {
    selectedIds: string[]; locked: boolean; onBusy: (busy: boolean) => void; onChanged: () => Promise<void>;
}) {
    const { i18n } = useTranslation();
    const language = (i18n?.resolvedLanguage ?? i18n?.language ?? 'en') as keyof typeof COPY;
    const [, label, review, apply, undo, note, noChange, failed, applied, undone, limit] = COPY[language] ?? COPY.en;
    const [edit, fieldLabel, albumField, artistField, creditLabel, addCredit, removeCredit, artistApplied, artistUndone, replaceNotice] = FIELD_COPY[language] ?? FIELD_COPY.en;
    const [field, setField] = useState<'album' | 'artist'>('album');
    const [credits, setCredits] = useState(['']);
    const [open, setOpen] = useState(false);
    const [album, setAlbum] = useState('');
    const [preview, setPreview] = useState<{ fingerprint: string; value: BatchPreview } | null>(null);
    const [receipt, setReceipt] = useState<BatchReceipt | null>(null);
    const [notice, setNotice] = useState('');
    const [error, setError] = useState(false);
    const [busy, setBusy] = useState(false);
    const active = useRef(false);
    const fingerprint = JSON.stringify([selectedIds, field, field === 'album' ? album : credits]);
    const currentPreview = preview?.fingerprint === fingerprint ? preview.value : null;
    const canReview = field === 'album' ? Boolean(album.trim()) : credits.every(credit => Boolean(credit.trim()));
    const run = async (task: () => Promise<void>) => {
        if (active.current || locked) return;
        active.current = true;
        setBusy(true); onBusy(true); setError(false); setNotice('');
        try { await task(); } catch { setError(true); } finally {
            active.current = false; setBusy(false); onBusy(false);
        }
    };
    const control = 'rounded-xl border border-current/20 px-3 py-2 text-sm disabled:opacity-40';
    return (
        <section className="rounded-xl border border-current/15 p-3">
            <button type="button" aria-expanded={open} disabled={locked || busy} className="rounded text-sm font-semibold focus-visible:outline" onClick={() => setOpen(!open)}>{edit}</button>
            {open && <div className="mt-2 space-y-2">
                <p className="text-xs opacity-75">{note}</p>
                <label className="grid gap-1 text-sm">{fieldLabel}
                    <select value={field} disabled={locked || busy} className="rounded border border-current/20 bg-transparent p-2"
                        onChange={event => { setField(event.target.value === 'artist' ? 'artist' : 'album'); setPreview(null); setNotice(''); setError(false); }}>
                        <option value="album">{albumField}</option>
                        <option value="artist">{artistField}</option>
                    </select>
                </label>
                {field === 'album' ? <label className="grid gap-1 text-sm">{label}
                    <input type="text" value={album} maxLength={200} disabled={locked || busy}
                        className="rounded border border-current/20 bg-transparent p-2"
                        onChange={event => { setAlbum(event.target.value); setPreview(null); }} />
                </label> : <div className="space-y-2">
                    <p className="text-xs opacity-75">{replaceNotice}</p>
                    {credits.map((credit, i) => <div className="flex flex-wrap items-end gap-2" key={i}>
                        <label className="grid min-w-0 flex-1 gap-1 text-sm">{creditLabel} {i + 1}
                            <input type="text" value={credit} maxLength={200} disabled={locked || busy}
                                className="rounded border border-current/20 bg-transparent p-2"
                                onChange={event => { setCredits(credits.map((value, idx) => idx === i ? event.target.value : value)); setPreview(null); }} />
                        </label>
                        {credits.length > 1 && <button type="button" disabled={locked || busy} className={control}
                            aria-label={`${removeCredit} ${i + 1}`}
                            onClick={() => { setCredits(credits.filter((_, idx) => idx !== i)); setPreview(null); }}>{removeCredit}</button>}
                    </div>)}
                    <button type="button" className={control} disabled={locked || busy || credits.length >= 12}
                        onClick={() => { setCredits([...credits, '']); setPreview(null); }}>{addCredit}</button>
                </div>}
                {selectedIds.length > MAX_ALBUM_BATCH && <p className="text-xs">{limit}</p>}
                <div className="flex flex-wrap gap-2">
                    <button type="button" className={control} disabled={locked || busy || !canReview || !selectedIds.length || selectedIds.length > MAX_ALBUM_BATCH}
                        onClick={() => void run(async () => {
                            setPreview(null);
                            const value: BatchPreview = field === 'album'
                                ? { kind: 'album', data: await previewAlbumBatch(selectedIds, album) }
                                : { kind: 'artist', data: await previewArtistBatch(selectedIds, credits) };
                            setPreview({ fingerprint, value });
                        })}>{review} ({selectedIds.length})</button>
                    {currentPreview?.data.rows.length ? <button type="button" className={control}
                        disabled={locked || busy} onClick={() => void run(async () => {
                            if (currentPreview.kind === 'album') {
                                setReceipt({ kind: 'album', data: await applyAlbumBatch(currentPreview.data) });
                                setNotice(applied);
                            } else {
                                setReceipt({ kind: 'artist', data: await applyArtistBatch(currentPreview.data) });
                                setNotice(artistApplied);
                            }
                            setPreview(null);
                            await onChanged().catch(error => console.warn('[Library] Could not refresh the folder after the saved batch edit', error));
                        })}>{apply} ({currentPreview.data.rows.length})</button> : null}
                    {receipt && <button type="button" className={control} disabled={locked || busy} onClick={() => void run(async () => {
                        if (receipt.kind === 'album') await undoAlbumBatch(receipt.data);
                        else await undoArtistBatch(receipt.data);
                        setReceipt(null); setPreview(null); setNotice(receipt.kind === 'album' ? undone : artistUndone);
                        await onChanged().catch(error => console.warn('[Library] Could not refresh the folder after the saved batch edit', error));
                    })}>{undo}</button>}
                </div>
                {currentPreview && (currentPreview.data.rows.length ? <ul className="max-h-52 space-y-1 overflow-auto text-xs">
                    {currentPreview.kind === 'album'
                        ? currentPreview.data.rows.map(row => <li key={row.before.songId} className="break-words"><strong>{row.title}</strong>: {row.album || '—'} → {currentPreview.data.album}</li>)
                        : currentPreview.data.rows.map(row => <li key={row.before.songId} className="break-words"><strong>{row.title}</strong>: {row.credits.join(' · ') || '—'} → {currentPreview.data.credits.join(' · ')}</li>)}
                </ul> : <p role="status" className="text-sm">{noChange}</p>)}
                {notice && <p role="status" className="text-sm">{notice}</p>}
                {error && <p role="alert" className="text-sm">{failed}</p>}
            </div>}
        </section>
    );
}
