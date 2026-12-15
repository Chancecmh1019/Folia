import { useEffect, useRef, useState } from 'react';
import type { ManualLibraryDraftPatch } from '../../../services/localLibraryCatalogService';

type Bridge = NonNullable<Window['electron']>;
type Preview = NonNullable<Awaited<ReturnType<NonNullable<Bridge['previewId3Writeback']>>>>;
type Receipt = Awaited<ReturnType<NonNullable<Bridge['applyId3Writeback']>>>;
const LABELS = {
    en: { choose: 'Choose MP3 and preview file tags', confirm: 'Write these tags to the MP3', cancel: 'Cancel file edit', before: 'Current tags on disk', after: 'Proposed file tags', warning: 'This changes the selected MP3, not just the Folia library. A verified backup is kept beside the MP3.', backup: 'Backup file', restore: 'Restore that backup', restored: 'Original MP3 restored.', failed: 'Could not complete the file operation. If a backup was created, it is still in the same folder.', none: 'The file already has the proposed values.', title: 'Title', artist: 'Artist', album: 'Album', track: 'Track number', disc: 'Disc number' },
    tw: { choose: '選擇 MP3 並預覽檔案標籤', confirm: '將這些標籤寫入 MP3', cancel: '取消修改檔案', before: '原檔實際標籤', after: '即將寫入的標籤', warning: '這會修改選取的 MP3，不只是 Folia 曲庫。已驗證的備份會保留在同一個資料夾。', backup: '備份檔', restore: '還原這份備份', restored: '已還原原始 MP3。', failed: '無法完成檔案操作。如果已建立備份，備份仍在同一個資料夾。', none: '原檔已是預覽中的值。', title: '曲名', artist: '歌手', album: '專輯', track: '曲序', disc: '碟號' },
    cn: { choose: '选择 MP3 并预览文件标签', confirm: '将这些标签写入 MP3', cancel: '取消修改文件', before: '原文件实际标签', after: '即将写入的标签', warning: '这会修改所选 MP3，而不只是 Folia 曲库。经验证的备份会保留在同一文件夹。', backup: '备份文件', restore: '还原这份备份', restored: '已还原原始 MP3。', failed: '无法完成文件操作。如果已建立备份，备份仍在同一文件夹。', none: '原文件已是预览中的值。', title: '曲名', artist: '歌手', album: '专辑', track: '曲序', disc: '碟号' },
};

export function id3PatchFromDraft(patch: ManualLibraryDraftPatch): Record<string, string | null> {
    return {
        ...(patch.title !== undefined ? { title: patch.title } : {}),
        ...(patch.artists !== undefined ? { artist: patch.artists.join('; ') || null } : {}),
        ...(patch.album !== undefined ? { album: patch.album || null } : {}),
        ...(patch.trackNumber !== undefined ? { track: patch.trackNumber === null ? null : String(patch.trackNumber) } : {}),
        ...(patch.discNumber !== undefined ? { disc: patch.discNumber === null ? null : String(patch.discNumber) } : {}),
    };
}

export function Id3WritebackAction({ patch, disabled, language }: { patch: ManualLibraryDraftPatch; disabled: boolean; language?: string }) {
    const bridge = window.electron;
    const locale = language === 'zh-TW' ? LABELS.tw : language === 'zh-CN' ? LABELS.cn : LABELS.en;
    const [preview, setPreview] = useState<Preview | null>(null);
    const [receipt, setReceipt] = useState<Receipt | null>(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState(false);
    const [restored, setRestored] = useState(false);
    const alive = useRef(true);
    const snapshot = useRef<string | null>(null);
    const values = id3PatchFromDraft(patch);
    const key = JSON.stringify(values);
    const latest = useRef(key);
    latest.current = key;
    useEffect(() => {
        alive.current = true;
        return () => { alive.current = false; };
    }, []);
    useEffect(() => {
        if (preview && snapshot.current !== key) {
            void bridge?.discardId3Writeback?.(preview.token).catch(() => {});
            setPreview(null);
        }
    }, [key, preview, bridge]);

    if (!bridge?.previewId3Writeback || !bridge.applyId3Writeback || !bridge.restoreId3Writeback) return null;
    const run = async (op: () => Promise<void>) => {
        if (busy) return;
        setBusy(true); setError(false);
        try { await op(); } catch { if (alive.current) setError(true); } finally { if (alive.current) setBusy(false); }
    };
    const buttonClass = 'rounded border border-current/20 px-3 py-1.5 text-sm disabled:opacity-40';
    return (
        <div className="mt-3 space-y-2 border-t border-current/10 pt-3">
            <button type="button" className={buttonClass} disabled={disabled || busy || preview !== null || receipt !== null}
                onClick={() => void run(async () => {
                    const proposal = await bridge.previewId3Writeback!(values);
                    if (!alive.current || latest.current !== key) {
                        if (proposal) void bridge.discardId3Writeback?.(proposal.token).catch(() => {});
                        return;
                    }
                    snapshot.current = key; setPreview(proposal); setRestored(false);
                })}>{locale.choose}</button>
            {preview && snapshot.current === key && (
                <div className="space-y-2 rounded-xl border border-amber-500/40 p-3 text-sm">
                    <p className="break-all font-semibold">{preview.displayName}</p>
                    <p>{locale.warning}</p>
                    {preview.changes.length ? <div className="grid grid-cols-2 gap-2 whitespace-pre-line break-words">
                        <div><strong>{locale.before}</strong>{preview.changes.map(change => <p key={change.field}>{locale[change.field as 'title'] ?? change.field}: {change.before ?? '—'}</p>)}</div>
                        <div><strong>{locale.after}</strong>{preview.changes.map(change => <p key={change.field}>{locale[change.field as 'title'] ?? change.field}: {change.after ?? '—'}</p>)}</div>
                    </div> : <p>{locale.none}</p>}
                    <div className="flex flex-wrap gap-2">
                        <button type="button" className={buttonClass} disabled={disabled || busy || !preview.changes.length}
                            onClick={() => void run(async () => {
                                setPreview(null);
                                const written = await bridge.applyId3Writeback!(preview.token);
                                if (alive.current) setReceipt(written);
                            })}>{locale.confirm}</button>
                        <button type="button" className={buttonClass} disabled={busy} onClick={() => {
                            void bridge.discardId3Writeback?.(preview.token).catch(() => {});
                            setPreview(null);
                        }}>{locale.cancel}</button>
                    </div>
                </div>
            )}
            {receipt && <div className="space-y-2 text-sm">
                <p role="status" className="break-all">{locale.backup}: {receipt.backupName}</p>
                {receipt.restoreToken && <button type="button" className={buttonClass} disabled={busy}
                    onClick={() => void run(async () => {
                        await bridge.restoreId3Writeback!(receipt.restoreToken!);
                        if (alive.current) { setReceipt(null); setRestored(true); }
                    })}>{locale.restore}</button>}
            </div>}
            {restored && <p role="status" className="text-sm">{locale.restored}</p>}
            {error && <p role="alert" className="text-sm">{locale.failed}</p>}
        </div>
    );
}
