import { resolveAppCopyLanguage } from '../../../i18n/languageLabels';
import { useEffect, useRef, useState } from 'react';
import type { LocalMetadataFields } from './LocalMetadataDraft';

type Bridge = NonNullable<Window['electron']>;
type Preview = NonNullable<Awaited<ReturnType<NonNullable<Bridge['previewId3Writeback']>>>>;
type Recovery = NonNullable<Awaited<ReturnType<NonNullable<Bridge['previewId3Recovery']>>>>;
type Receipt = Awaited<ReturnType<NonNullable<Bridge['applyId3Writeback']>>>;
const LABELS = {
    en: { choose: 'Choose MP3 and preview file tags', confirm: 'Write these tags to the MP3', cancel: 'Cancel file edit', before: 'Current tags on disk', after: 'Proposed file tags', warning: 'This changes the selected MP3, not just the Folia library. A verified backup is kept beside the MP3.', backup: 'Backup file', restore: 'Restore that backup', restored: 'Original MP3 restored.', failed: 'Could not complete the file operation. If a backup was created, it is still in the same folder.', none: 'The file already has the proposed values.', title: 'Title', artist: 'Artist', album: 'Album', track: 'Track number', disc: 'Disc number' },
    'zh-TW': { choose: '選擇 MP3 並預覽檔案標籤', confirm: '將這些標籤寫入 MP3', cancel: '取消修改檔案', before: '原檔實際標籤', after: '即將寫入的標籤', warning: '這會修改選取的 MP3，不只是 Folia 曲庫。已驗證的備份會保留在同一個資料夾。', backup: '備份檔', restore: '還原這份備份', restored: '已還原原始 MP3。', failed: '無法完成檔案操作。如果已建立備份，備份仍在同一個資料夾。', none: '原檔已是預覽中的值。', title: '曲名', artist: '歌手', album: '專輯', track: '曲序', disc: '碟號' },
    ja: { choose: 'MP3 を選択してファイルタグをプレビュー', confirm: '選択したタグを MP3 に書き込む', cancel: 'ファイルの編集をキャンセル', before: 'ファイルに保存されているタグ', after: '書き込み予定のタグ', warning: 'この操作では Folia ライブラリだけでなく、選択した MP3 ファイルが変更されます。確認済みのバックアップは同じフォルダーに残ります。', backup: 'バックアップファイル', restore: 'このバックアップを復元', restored: '元の MP3 を復元しました。', failed: 'ファイル操作を完了できませんでした。バックアップが作成されていれば、同じフォルダーに残っています。', none: 'ファイルにはすでにプレビューと同じ値が保存されています。', title: '曲名', artist: 'アーティスト', album: 'アルバム', track: '曲番号', disc: 'ディスク番号' },
    ko: { choose: 'MP3 선택 및 파일 태그 미리보기', confirm: '선택한 태그를 MP3에 쓰기', cancel: '파일 편집 취소', before: '파일에 저장된 현재 태그', after: '쓸 태그 미리보기', warning: '이 작업은 Folia 보관함뿐만 아니라 선택한 MP3 파일을 변경합니다. 확인된 백업 파일은 같은 폴더에 보관됩니다.', backup: '백업 파일', restore: '이 백업 복구', restored: '원본 MP3를 복구했습니다.', failed: '파일 작업을 완료하지 못했습니다. 백업이 생성되었다면 같은 폴더에 남아 있습니다.', none: '파일에 미리보기와 같은 값이 이미 저장되어 있습니다.', title: '곡 제목', artist: '아티스트', album: '앨범', track: '트랙 번호', disc: '디스크 번호' },
};

const RECOVERY_LABELS: Record<string, { choose: string; guide: string; confirm: string; cancel: string }> = {
    en: { choose: 'Recover a Folia MP3 backup', guide: 'Select the edited MP3 first, then its Folia backup in the same folder.', confirm: 'Restore the verified original MP3', cancel: 'Cancel recovery' },
    'zh-TW': { choose: '從 Folia 備份還原 MP3', guide: '先選擇修改後的 MP3，再選同一個資料夾內的 Folia 備份。', confirm: '還原已驗證的原始 MP3', cancel: '取消還原' },
    ja: { choose: 'Folia のバックアップから MP3 を復元', guide: '編集済み MP3 を選択し、同じフォルダーにある Folia のバックアップを選択します。', confirm: '確認済みの元の MP3 を復元', cancel: '復元をキャンセル' },
    ko: { choose: 'Folia MP3 백업 복구', guide: '편집한 MP3를 먼저 선택한 다음 같은 폴더의 Folia 백업을 선택하세요.', confirm: '확인된 원본 MP3 복구', cancel: '복구 취소' },
};

const ID3_FIELDS = ['title', 'artist', 'album', 'track', 'disc'] as const;
type Id3Field = typeof ID3_FIELDS[number];

const FIELD_COPY: Record<string, { select: string; folder: string; labels?: LocalMetadataFields }> = {
    en: { select: 'Select only the fields to write into the MP3', folder: 'Selected folder' },
    'zh-TW': { select: '只勾選要寫入 MP3 的欄位', folder: '選取的資料夾' },
    ja: { select: 'MP3 に書き込む項目だけを選択', folder: '選択したフォルダー', labels: {
        title: '曲名', artist: 'アーティスト', album: 'アルバム', track: '曲番号', disc: 'ディスク番号',
    } },
    ko: { select: 'MP3에 쓸 항목만 선택', folder: '선택한 폴더', labels: {
        title: '곡 제목', artist: '아티스트', album: '앨범', track: '트랙 번호', disc: '디스크 번호',
    } },
};

const WRITEBACK_COPY: Record<string, [string, string]> = {
    en: ['Edit MP3 file tags (ID3)', 'To write ID3 tags to the original MP3, open Folia on desktop.'],
    'zh-TW': ['編輯 MP3 檔案標籤（ID3）', '如要將 ID3 標籤寫回原始 MP3，請使用 Folia 桌面版。'],
    ja: ['MP3 ファイルのタグを編集（ID3）', '元の MP3 に ID3 タグを書き込むには、Folia のデスクトップ版を使用してください。'],
    ko: ['MP3 파일 태그 편집(ID3)', '원본 MP3에 ID3 태그를 쓰려면 Folia 데스크톱을 사용하세요.'],
};

export function selectedId3Values(draft: LocalMetadataFields, selected: ReadonlySet<Id3Field>): Record<string, string | null> {
    return Object.fromEntries(ID3_FIELDS.filter(field => selected.has(field)).map(field => {
        const value = field === 'artist'
            ? draft[field].split('\n').map(name => name.trim()).filter(Boolean).join('; ')
            : draft[field].trim();
        return [field, value || null];
    }));
}

export function Id3WritebackAction({ draft, disabled, language }: { draft: LocalMetadataFields; disabled: boolean; language?: string }) {
    const bridge = window.electron;
    const copyLanguage = resolveAppCopyLanguage(language);
    const locale = LABELS[copyLanguage];
    const [preview, setPreview] = useState<Preview | null>(null);
    const fields = FIELD_COPY[copyLanguage];
    const names = fields.labels ?? locale;
    const [selected, setSelected] = useState<Set<Id3Field>>(() => new Set());
    const recoveryLabels = RECOVERY_LABELS[copyLanguage];
    const [recovery, setRecovery] = useState<Recovery | null>(null);
    const [receipt, setReceipt] = useState<Receipt | null>(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState(false);
    const [restored, setRestored] = useState(false);
    const alive = useRef(true);
    const snapshot = useRef<string | null>(null);
    const values = selectedId3Values(draft, selected);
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

    const [heading, desktopOnly] = WRITEBACK_COPY[copyLanguage];
    if (!bridge?.previewId3Writeback || !bridge.applyId3Writeback || !bridge.restoreId3Writeback) {
        return !bridge ? <p className="mt-3 text-xs opacity-70">{desktopOnly}</p> : null;
    }
    const run = async (op: () => Promise<void>) => {
        if (busy) return;
        setBusy(true); setError(false);
        try { await op(); } catch { if (alive.current) setError(true); } finally { if (alive.current) setBusy(false); }
    };
    const buttonClass = 'rounded border border-current/20 px-3 py-1.5 text-sm disabled:opacity-40';
    return (
        <div className="mt-3 space-y-2 border-t border-current/10 pt-3">
            <h4 className="text-sm font-semibold">{heading}</h4>
            {!preview && !receipt && !recovery && (
                <fieldset disabled={disabled || busy} className="flex flex-wrap gap-3 text-xs">
                    <legend className="mb-2">{fields.select}</legend>
                    {ID3_FIELDS.map(field => <label key={field} className="flex items-center gap-1.5">
                        <input type="checkbox" checked={selected.has(field)} onChange={event => {
                            const checked = event.target.checked;
                            setSelected(previous => {
                                const next = new Set(previous);
                                if (checked) next.add(field); else next.delete(field);
                                return next;
                            });
                        }} />
                        {names[field]}
                    </label>)}
                </fieldset>
            )}
            <button type="button" className={buttonClass} disabled={disabled || busy || !selected.size || preview !== null || receipt !== null || recovery !== null}
                onClick={() => void run(async () => {
                    const proposal = await bridge.previewId3Writeback!(values);
                    if (!alive.current || latest.current !== key) {
                        if (proposal) void bridge.discardId3Writeback?.(proposal.token).catch(() => {});
                        return;
                    }
                    snapshot.current = key; setPreview(proposal); setRestored(false);
                })}>{locale.choose}</button>
            {bridge.previewId3Recovery && !preview && !receipt && !recovery && (
                <div className="space-y-1 text-xs">
                    <button type="button" className={buttonClass} disabled={busy}
                        onClick={() => void run(async () => {
                            const next = await bridge.previewId3Recovery!();
                            if (alive.current) { setRecovery(next); setRestored(false); }
                            else if (next) void bridge.discardId3Writeback?.(next.restoreToken).catch(() => {});
                        })}>{recoveryLabels.choose}</button>
                    <p className="opacity-75">{recoveryLabels.guide}</p>
                </div>
            )}
            {recovery && (
                <div className="space-y-2 rounded-xl border border-amber-500/40 p-3 text-sm">
                    <p className="break-all font-semibold">{recovery.displayName}</p>
                    <p className="break-all">{fields.folder}: {recovery.displayFolder}</p>
                    <p className="break-all">{locale.backup}: {recovery.backupName}</p>
                    <button type="button" disabled={busy} className={buttonClass} onClick={() => void run(async () => {
                        await bridge.restoreId3Writeback!(recovery.restoreToken);
                        if (alive.current) { setRecovery(null); setRestored(true); }
                    })}>{recoveryLabels.confirm}</button>
                    <button type="button" disabled={busy} className={buttonClass} onClick={() => {
                        void bridge.discardId3Writeback?.(recovery.restoreToken).catch(() => {});
                        setRecovery(null);
                    }}>{recoveryLabels.cancel}</button>
                </div>
            )}
            {preview && snapshot.current === key && (
                <div className="space-y-2 rounded-xl border border-amber-500/40 p-3 text-sm">
                    <p className="break-all font-semibold">{preview.displayName}</p>
                    <p className="break-all">{fields.folder}: {preview.displayFolder}</p>
                    <p>{locale.warning}</p>
                    {preview.changes.length ? <div className="grid grid-cols-2 gap-2 whitespace-pre-line break-words">
                        <div><strong>{locale.before}</strong>{preview.changes.map(change => <p key={change.field}>{names[change.field as Id3Field] ?? change.field}: {change.before ?? '—'}</p>)}</div>
                        <div><strong>{locale.after}</strong>{preview.changes.map(change => <p key={change.field}>{names[change.field as Id3Field] ?? change.field}: {change.after ?? '—'}</p>)}</div>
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
