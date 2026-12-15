import { useRef, useState } from 'react';
import type { LocalSong } from '../../../types';
import { applyLocalLyricDraft, isEditableLineLrc, localLyricDraftSnapshot, undoLocalLyricDraft, type LocalLyricDraftReceipt } from '../../../services/localLibraryLyricDraft';

const labels = {
    en: ['Lyrics in the audio file', 'Embedded original', 'Embedded translation', 'No embedded lyrics', 'Make a line-timed copy', 'Line-synchronized LRC draft', 'Use this LRC in Folia', 'Undo lyric edit', 'Only Folia’s original lyric source changes. The audio file and translations are not modified.', 'Enter standard LRC with a timestamp on each lyric line.', 'Existing local lyrics use another format. They will not be overwritten here.', 'Saved for Folia playback.', 'Previous lyrics restored.', 'Could not complete the edit. Reopen the editor to check current lyrics.'],
    'zh-TW': ['音訊檔內嵌歌詞', '內嵌原文', '內嵌翻譯', '此檔案沒有內嵌歌詞', '複製到逐行歌詞草稿', '逐行同步 LRC 草稿', '在 Folia 使用這份 LRC', '復原歌詞編輯', '只改 Folia 使用的原文歌詞來源，不修改音訊檔或翻譯。', '請輸入標準 LRC，每行歌詞都要有時間標記。', '現有本機歌詞採用其他格式，這裡不會覆寫。', '已儲存供 Folia 播放使用。', '已復原原先的歌詞。', '無法完成編輯，請重新開啟確認目前的歌詞。'],
    'zh-CN': ['音频文件内嵌歌词', '内嵌原文', '内嵌翻译', '此文件没有内嵌歌词', '复制到逐行歌词草稿', '逐行同步 LRC 草稿', '在 Folia 使用此 LRC', '撤销歌词编辑', '只更改 Folia 使用的原文歌词来源，不更改音频文件或翻译。', '请输入标准 LRC，每行歌词都需要时间标记。', '现有本地歌词采用其他格式，不会在这里被覆盖。', '已保存供 Folia 播放。', '已恢复原有歌词。', '无法完成编辑，请重新打开确认当前歌词。'],
    ja: ['音声ファイルの埋め込み歌詞', '埋め込み原文', '埋め込み翻訳', '埋め込み歌詞はありません', '行同期の下書きにコピー', '行同期 LRC の下書き', 'この LRC を Folia で使用', '歌詞編集を元に戻す', 'Folia の原文歌詞ソースのみ変更します。音声ファイルと翻訳には変更を加えません。', '各行に時刻のある標準 LRC を入力してください。', '既存のローカル歌詞は別形式です。ここでは上書きされません。', 'Folia の再生用に保存しました。', '以前の歌詞に戻しました。', '操作を完了できませんでした。開き直して現在の歌詞を確認してください。'],
    ko: ['오디오 파일 내장 가사', '내장 원문', '내장 번역', '내장 가사가 없습니다', '줄 단위 가사 초안으로 복사', '줄 동기화 LRC 초안', '이 LRC를 Folia에서 사용', '가사 편집 실행 취소', 'Folia의 원문 가사 소스만 변경됩니다. 오디오 파일과 번역은 수정되지 않습니다.', '각 가사 줄에 타임스탬프가 있는 표준 LRC를 입력하세요.', '기존 로컬 가사는 다른 형식입니다. 여기서 덮어쓰지 않습니다.', 'Folia 재생용으로 저장했습니다.', '이전 가사를 복원했습니다.', '편집을 완료하지 못했습니다. 다시 열어 현재 가사를 확인하세요.'],
};

export function LocalLyricDraft({ song, language, onChanged }: { song: LocalSong; language?: string; onChanged: () => Promise<void> }) {
    const [heading, main, translation, empty, copy, label, apply, undo, note, invalid, locked, saved, restored, failed] =
        labels[language as keyof typeof labels] ?? labels.en;
    const [baseline, setBaseline] = useState(() => localLyricDraftSnapshot(song));
    const [draft, setDraft] = useState(() => isEditableLineLrc(song.localLyricsContent ?? '') ? song.localLyricsContent! : '');
    const [receipt, setReceipt] = useState<LocalLyricDraftReceipt | null>(null);
    const [busy, setBusy] = useState(false);
    const [state, setState] = useState<'idle' | 'saved' | 'restored' | 'failed'>('idle');
    const active = useRef(false);
    const valid = isEditableLineLrc(draft);
    const blocked = Boolean(baseline.localLyricsContent && !isEditableLineLrc(baseline.localLyricsContent));
    const embedded = song.hasEmbeddedLyrics ? song.embeddedLyricsContent : undefined;
    const translated = song.hasEmbeddedTranslationLyrics ? song.embeddedTranslationLyricsContent : undefined;
    const run = async (action: () => Promise<void>) => {
        if (active.current) return;
        active.current = true; setBusy(true); setState('idle');
        try {
            await action();
            await onChanged().catch(error => console.warn('[Library] Lyrics saved but the views could not refresh', error));
        } catch { setState('failed'); } finally { active.current = false; setBusy(false); }
    };
    const control = 'rounded border border-current/20 px-3 py-1.5 text-sm disabled:opacity-40';
    return <details className="rounded-xl border border-current/15 p-3">
        <summary className="cursor-pointer text-sm font-semibold">{heading}</summary>
        <p className="my-2 text-xs opacity-75">{note}</p>
        {!embedded && !translated && <p className="text-xs">{empty}</p>}
        {embedded && <details className="mb-1 text-sm"><summary>{main}</summary>
            <pre className="mt-1 max-h-36 overflow-auto whitespace-pre-wrap break-words text-xs">{embedded}</pre></details>}
        {translated && <details className="mb-1 text-sm"><summary>{translation}</summary>
            <pre className="mt-1 max-h-36 overflow-auto whitespace-pre-wrap break-words text-xs">{translated}</pre></details>}
        {isEditableLineLrc(embedded ?? '') && <button type="button" className={control} disabled={busy || blocked}
            onClick={() => setDraft(embedded!)}>{copy}</button>}
        {blocked ? <p className="mt-2 text-xs">{locked}</p> : <label className="mt-2 grid gap-1 text-sm">{label}
            <textarea className="min-w-0 rounded border border-current/20 bg-transparent p-2" rows={5} value={draft} maxLength={131072}
                aria-invalid={Boolean(draft && !valid)} disabled={busy} onChange={event => { setDraft(event.target.value); setState('idle'); }} />
        </label>}
        {!blocked && draft && !valid && <p role="status" className="text-xs">{invalid}</p>}
        <div className="mt-2 flex flex-wrap gap-2">
            {!blocked && <button type="button" className={control} disabled={busy || !valid || draft === baseline.localLyricsContent && baseline.lyricsSource === 'local'}
                onClick={() => void run(async () => {
                    const next = await applyLocalLyricDraft(song.id, draft, baseline);
                    setBaseline(next.after); setReceipt(next); setState('saved');
                })}>{apply}</button>}
            {receipt && <button type="button" className={control} disabled={busy} onClick={() => void run(async () => {
                await undoLocalLyricDraft(receipt);
                setBaseline(receipt.before); setDraft(receipt.before.localLyricsContent ?? ''); setReceipt(null); setState('restored');
            })}>{undo}</button>}
        </div>
        {state === 'failed' && <p role="alert" className="text-xs">{failed}</p>}
        {(state === 'saved' || state === 'restored') && <p role="status" className="text-xs">{state === 'saved' ? saved : restored}</p>}
    </details>;
}
