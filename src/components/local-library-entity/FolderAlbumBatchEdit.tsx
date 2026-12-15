import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { MAX_ALBUM_BATCH, applyAlbumBatch, previewAlbumBatch, undoAlbumBatch, type AlbumBatchPreview, type AlbumBatchReceipt } from '../../services/localLibraryAlbumBatch';

const COPY = {
    en: ['Edit selected albums', 'Album name', 'Review changes', 'Apply to Folia library', 'Undo last batch edit', 'Only the library changes. Audio files and embedded tags are not modified.', 'No selected tracks need changing.', 'The batch could not be completed. Review the current album name and selected tracks.', 'Album assignments updated.', 'Original album assignments restored.', 'Select up to 100 tracks.'],
    'zh-TW': ['批次編輯專輯', '專輯名稱', '檢視變更', '套用到 Folia 曲庫', '復原上次批次編輯', '只更新曲庫，不修改音訊檔或內嵌標籤。', '所選曲目不需要變更。', '無法完成這批操作，請重新檢視專輯名稱與所選曲目。', '已更新專輯歸屬。', '已復原原本的專輯歸屬。', '一次最多選取 100 首曲目。'],
    'zh-CN': ['批量编辑专辑', '专辑名称', '查看变更', '应用到 Folia 曲库', '撤销上次批量编辑', '只更新曲库，不修改音频文件或内嵌标签。', '所选曲目不需要变更。', '无法完成本批操作，请重新检查专辑名称和所选曲目。', '已更新专辑归属。', '已恢复原有的专辑归属。', '一次最多选择 100 首曲目。'],
    ja: ['選択した曲のアルバムを一括編集', 'アルバム名', '変更を確認', 'Folia ライブラリに適用', '直前の一括編集を元に戻す', '変更はライブラリにのみ適用されます。音声ファイルや埋め込みタグは変更されません。', '変更が必要な曲はありません。', '操作を完了できませんでした。アルバム名と選択した曲を確認してください。', 'アルバムの割り当てを更新しました。', '元のアルバムの割り当てに戻しました。', '一度に選択できるのは100曲までです。'],
    ko: ['선택한 곡의 앨범 일괄 편집', '앨범 이름', '변경 내용 검토', 'Folia 보관함에 적용', '마지막 일괄 편집 실행 취소', '보관함만 변경됩니다. 오디오 파일과 내장 태그는 변경되지 않습니다.', '변경할 곡이 없습니다.', '일괄 작업을 완료하지 못했습니다. 앨범 이름과 선택한 곡을 확인하세요.', '앨범 배정을 변경했습니다.', '이전 앨범 배정을 복원했습니다.', '한 번에 최대 100곡을 선택할 수 있습니다.'],
};

export function FolderAlbumBatchEdit({ selectedIds, locked, onBusy, onChanged }: {
    selectedIds: string[]; locked: boolean; onBusy: (busy: boolean) => void; onChanged: () => Promise<void>;
}) {
    const { i18n } = useTranslation();
    const language = (i18n?.resolvedLanguage ?? i18n?.language ?? 'en') as keyof typeof COPY;
    const [edit, label, review, apply, undo, note, noChange, failed, applied, undone, limit] = COPY[language] ?? COPY.en;
    const [open, setOpen] = useState(false);
    const [album, setAlbum] = useState('');
    const [preview, setPreview] = useState<{ fingerprint: string; value: AlbumBatchPreview } | null>(null);
    const [receipt, setReceipt] = useState<AlbumBatchReceipt | null>(null);
    const [notice, setNotice] = useState('');
    const [error, setError] = useState(false);
    const [busy, setBusy] = useState(false);
    const active = useRef(false);
    const fingerprint = JSON.stringify([selectedIds, album]);
    const currentPreview = preview?.fingerprint === fingerprint ? preview.value : null;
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
                <label className="grid gap-1 text-sm">{label}
                    <input type="text" value={album} maxLength={200} disabled={locked || busy}
                        className="rounded border border-current/20 bg-transparent p-2"
                        onChange={event => { setAlbum(event.target.value); setPreview(null); }} />
                </label>
                {selectedIds.length > MAX_ALBUM_BATCH && <p className="text-xs">{limit}</p>}
                <div className="flex flex-wrap gap-2">
                    <button type="button" className={control} disabled={locked || busy || !album.trim() || !selectedIds.length || selectedIds.length > MAX_ALBUM_BATCH}
                        onClick={() => void run(async () => {
                            setPreview(null);
                            const value = await previewAlbumBatch(selectedIds, album);
                            setPreview({ fingerprint, value });
                        })}>{review} ({selectedIds.length})</button>
                    {currentPreview?.rows.length ? <button type="button" className={control}
                        disabled={locked || busy} onClick={() => void run(async () => {
                            const next = await applyAlbumBatch(currentPreview);
                            setReceipt(next); setPreview(null); setNotice(applied);
                            await onChanged().catch(error => console.warn('[Library] Could not refresh the folder after the saved batch edit', error));
                        })}>{apply} ({currentPreview.rows.length})</button> : null}
                    {receipt && <button type="button" className={control} disabled={locked || busy} onClick={() => void run(async () => {
                        await undoAlbumBatch(receipt);
                        setReceipt(null); setPreview(null); setNotice(undone);
                        await onChanged().catch(error => console.warn('[Library] Could not refresh the folder after the saved batch edit', error));
                    })}>{undo}</button>}
                </div>
                {currentPreview && (currentPreview.rows.length ? <ul className="max-h-52 space-y-1 overflow-auto text-xs">
                    {currentPreview.rows.map(row => <li key={row.before.songId} className="break-words"><strong>{row.title}</strong>: {row.album || '—'} → {currentPreview.album}</li>)}
                </ul> : <p role="status" className="text-sm">{noChange}</p>)}
                {notice && <p role="status" className="text-sm">{notice}</p>}
                {error && <p role="alert" className="text-sm">{failed}</p>}
            </div>}
        </section>
    );
}
