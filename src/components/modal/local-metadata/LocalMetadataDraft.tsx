import { useEffect, useRef, useState } from 'react';
import { Id3WritebackAction } from './Id3WritebackAction';
import type { CoverArtArchiveSelection } from '../../../services/musicBrainzMetadataSearch';
import { validateLocalSongCover, type LibraryCoverSelection } from '../../../services/localSongCoverSelection';
import type { ManualLibraryDraftPatch } from '../../../services/localLibraryCatalogService';

const fields = ['title', 'artist', 'album', 'track', 'disc'] as const;
type Field = typeof fields[number];
export type LocalMetadataFields = Record<Field, string>;
type Copy = { heading: string; note: string; before: string; after: string; reset: string; invalid: string; labels: LocalMetadataFields };

const COPY: Record<string, Copy> = {
    en: { heading: 'Edit metadata draft', note: 'Preview only. Changes are not saved to the library or the audio file.', before: 'Before', after: 'Preview', reset: 'Reset draft', invalid: 'Enter a title. Track and disc must be blank or whole numbers from 1 to 9999.', labels: { title: 'Title', artist: 'Artist', album: 'Album', track: 'Track number', disc: 'Disc number' } },
    'zh-TW': { heading: '編輯曲目資料草稿', note: '僅供預覽，不會儲存到曲庫或寫回音訊檔。', before: '原本', after: '預覽', reset: '重設草稿', invalid: '請填寫曲名。曲序與碟號可留空，或填入 1 至 9999 的整數。', labels: { title: '曲名', artist: '歌手', album: '專輯', track: '曲序', disc: '碟號' } },
    'zh-CN': { heading: '编辑曲目资料草稿', note: '仅供预览，不会保存到曲库或写回音频文件。', before: '原本', after: '预览', reset: '重置草稿', invalid: '请填写曲名。曲序和碟号可留空，或填入 1 至 9999 的整数。', labels: { title: '曲名', artist: '歌手', album: '专辑', track: '曲序', disc: '碟号' } },
    ja: { heading: '曲情報の下書きを編集', note: 'プレビューのみ。ライブラリや音声ファイルには保存されません。', before: '変更前', after: 'プレビュー', reset: '下書きをリセット', invalid: '曲名を入力してください。曲番号とディスク番号は空欄か、1～9999の整数を入力してください。', labels: { title: '曲名', artist: 'アーティスト', album: 'アルバム', track: '曲番号', disc: 'ディスク番号' } },
    ko: { heading: '곡 정보 초안 편집', note: '미리보기 전용입니다. 보관함이나 오디오 파일에 저장되지 않습니다.', before: '변경 전', after: '미리보기', reset: '초안 초기화', invalid: '곡 제목을 입력하세요. 트랙과 디스크 번호는 비워 두거나 1~9999 사이의 정수를 입력하세요.', labels: { title: '곡 제목', artist: '아티스트', album: '앨범', track: '트랙 번호', disc: '디스크 번호' } },
    in: { heading: 'Edit draf metadata', note: 'Hanya pratinjau. Perubahan tidak disimpan ke pustaka atau berkas audio.', before: 'Sebelum', after: 'Pratinjau', reset: 'Atur ulang draf', invalid: 'Masukkan judul. Nomor trek dan cakram boleh kosong atau berupa bilangan bulat 1–9999.', labels: { title: 'Judul', artist: 'Artis', album: 'Album', track: 'Nomor trek', disc: 'Nomor cakram' } },
    vi: { heading: 'Sửa bản nháp thông tin bài hát', note: 'Chỉ xem trước. Thay đổi không được lưu vào thư viện hay tệp âm thanh.', before: 'Trước khi sửa', after: 'Xem trước', reset: 'Đặt lại bản nháp', invalid: 'Nhập tên bài hát. Số thứ tự bài và số đĩa có thể để trống hoặc là số nguyên từ 1 đến 9999.', labels: { title: 'Tên bài hát', artist: 'Nghệ sĩ', album: 'Album', track: 'Số thứ tự bài', disc: 'Số đĩa' } },
};

const invalidNumber = (value: string): boolean => value !== '' && !/^[1-9][0-9]{0,3}$/.test(value);

type ImportedDraft = Partial<LocalMetadataFields>;

/** Each supplied candidate field is optional; explicitly typed fields always take precedence. */
export const buildLibraryDraftPatch = (current: LocalMetadataFields, imported: ImportedDraft, edits: ImportedDraft): ManualLibraryDraftPatch => {
    const values = { ...current, ...imported, ...edits };
    const patch: ManualLibraryDraftPatch = {};
    for (const field of fields) {
        const value = values[field].trim();
        if (value === current[field].trim()) continue;
        if (field === 'title') patch.title = value;
        if (field === 'artist') patch.artists = value.split('\n').map(name => name.trim()).filter(Boolean);
        if (field === 'album') patch.album = value;
        if (field === 'track') patch.trackNumber = value ? Number(value) : null;
        if (field === 'disc') patch.discNumber = value ? Number(value) : null;
    }
    return patch;
};

export interface LocalMetadataDraftProps {
    current: LocalMetadataFields;
    language?: string;
    onApply?: (patch: ManualLibraryDraftPatch) => Promise<void>;
    coverPreview?: CoverArtArchiveSelection;
    hasLibraryCover?: boolean;
    currentCover?: string | null;
    candidate?: { fields: ImportedDraft; source: string };
}

const APPLY_COPY: Record<string, { import: string; apply: string; note: string; failure: string; credits: string }> = {
    en: { import: 'Import selected result into draft', apply: 'Apply to Folia library', note: 'Only the Folia library changes. The audio file and original tags are unchanged.', failure: 'Could not update the library.', credits: 'One artist credit per line.' },
    'zh-TW': { import: '將選取的結果匯入草稿', apply: '套用到 Folia 曲庫', note: '只更新 Folia 曲庫，不會修改音訊檔或原始標籤。', failure: '無法更新曲庫。', credits: '每行填寫一位歌手或團名。' },
    'zh-CN': { import: '将所选结果导入草稿', apply: '应用到 Folia 曲库', note: '只更新 Folia 曲库，不会修改音频文件或原始标签。', failure: '无法更新曲库。', credits: '每行填写一位歌手或团名。' },
    ja: { import: '選択した検索結果を下書きに取り込む', apply: 'Folia ライブラリに適用', note: '変更は Folia ライブラリだけに適用されます。音声ファイルと元のタグは変更されません。', failure: 'ライブラリを更新できませんでした。', credits: 'アーティスト名は1行に1つ入力します。' },
    ko: { import: '선택한 결과를 초안으로 가져오기', apply: 'Folia 보관함에 적용', note: 'Folia 보관함만 변경됩니다. 오디오 파일과 원본 태그는 변경되지 않습니다.', failure: '보관함을 업데이트하지 못했습니다.', credits: '한 줄에 아티스트 한 명을 입력하세요.' },
};

const COVER_COPY: Record<string, { choose: string; restore: string; fallback: string; caption: string }> = {
    en: { choose: 'Use this cover in the library', restore: 'Remove library cover override', fallback: 'Use the previous cover source', caption: 'Cover Art Archive artwork' },
    'zh-TW': { choose: '在曲庫使用此封面', restore: '移除曲庫自訂封面', fallback: '恢復原先的封面來源', caption: 'Cover Art Archive 封面' },
    'zh-CN': { choose: '在曲库使用此封面', restore: '移除曲库自定义封面', fallback: '恢复原先的封面来源', caption: 'Cover Art Archive 封面' },
    ja: { choose: 'ライブラリでこの表紙を使用', restore: 'ライブラリの表紙指定を解除', fallback: '元の表紙ソースを使用', caption: 'Cover Art Archive の表紙' },
    ko: { choose: '이 표지를 보관함에 사용', restore: '보관함 표지 지정 해제', fallback: '이전 표지 출처 사용', caption: 'Cover Art Archive 표지' },
};

const LOCAL_COVER_COPY = {
    en: ['Choose a cover image', 'Image from your device', 'Choose a valid PNG or JPEG up to 1 MiB and 2048 × 2048 pixels.'],
    'zh-TW': ['選擇封面圖片', '裝置上的圖片', '請選擇可正常開啟的 PNG 或 JPEG，不超過 1 MiB 與 2048 × 2048 像素。'],
    'zh-CN': ['选择封面图片', '设备上的图片', '请选择可正常打开的 PNG 或 JPEG，不超过 1 MiB 和 2048 × 2048 像素。'],
    ja: ['表紙画像を選択', '端末内の画像', '1 MiB、2048 × 2048 ピクセル以下の有効な PNG または JPEG を選択してください。'],
    ko: ['표지 이미지 선택', '기기의 이미지', '1 MiB, 2048 × 2048픽셀 이하의 유효한 PNG 또는 JPEG를 선택하세요.'],
};

export function LocalMetadataDraft({ current, language, onApply, candidate, coverPreview, hasLibraryCover, currentCover }: LocalMetadataDraftProps) {
    const copy = COPY[language ?? 'en'] ?? COPY.en;
    const action = APPLY_COPY[language ?? 'en'] ?? APPLY_COPY.en;
    const art = COVER_COPY[language ?? 'en'] ?? COVER_COPY.en;
    const [pickCover, localCaption, rejectedCover] = LOCAL_COVER_COPY[language as keyof typeof LOCAL_COVER_COPY] ?? LOCAL_COVER_COPY.en;
    const [chosenCover, setChosenCover] = useState<LibraryCoverSelection | null | undefined>();
    const [localUrl, setLocalUrl] = useState<string>();
    const [coverLoading, setCoverLoading] = useState(false);
    const [coverError, setCoverError] = useState(false);
    const request = useRef(0);
    const localImage = chosenCover && 'source' in chosenCover ? chosenCover.image : null;
    useEffect(() => () => { request.current++; }, []);
    useEffect(() => {
        if (!localImage) { setLocalUrl(undefined); return; }
        const url = URL.createObjectURL(localImage);
        setLocalUrl(url);
        return () => URL.revokeObjectURL(url);
    }, [localImage]);
    const selectLocalImage = async (file: File) => {
        const current = ++request.current;
        setCoverLoading(true);
        setCoverError(false);
        try {
            const image = await validateLocalSongCover(file);
            if (current === request.current) setChosenCover({ source: 'local-image', image });
        } catch {
            if (current === request.current) setCoverError(true);
        } finally {
            if (current === request.current) setCoverLoading(false);
        }
    };
    const [edits, setEdits] = useState<ImportedDraft>({});
    const [imported, setImported] = useState<ImportedDraft>({});
    const [source, setSource] = useState('');
    const [opened, setOpened] = useState(false);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState(false);
    const values = { ...current, ...imported, ...edits };
    const patch = buildLibraryDraftPatch(current, imported, edits);
    if (chosenCover !== undefined) patch.libraryCover = chosenCover;
    const hasChanges = Object.keys(patch).length > 0;
    const invalid = (field: Field): boolean => {
        const value = values[field].trim();
        return field === 'title' ? value.length === 0 : field === 'track' || field === 'disc' ? invalidNumber(value) : false;
    };
    const hasInvalid = fields.some(invalid);
    const setField = (field: Field, value: string) => setEdits(prev => ({ ...prev, [field]: value }));
    const apply = async () => {
        if (!onApply || !hasChanges || hasInvalid || saving || coverLoading) return;
        setSaving(true);
        setError(false);
        try { await onApply(patch); } catch { setError(true); } finally { setSaving(false); }
    };
    return (
        <section className="rounded-xl border border-current/15 p-3">
            <div className="flex flex-wrap items-center gap-2">
                <button type="button" aria-expanded={opened} className="rounded text-sm font-semibold focus-visible:outline" onClick={() => setOpened(!opened)}>{copy.heading}</button>
                {candidate && <button type="button" disabled={saving} className="rounded border border-current/20 px-3 py-1.5 text-sm" onClick={() => {
                    setImported(candidate.fields);
                    setSource(candidate.source);
                    setOpened(true);
                }}>{action.import} · {candidate.source}</button>}
                {onApply && coverPreview && <button type="button" disabled={saving || coverLoading}
                    className="rounded border border-current/20 px-3 py-1.5 text-sm" onClick={() => {
                        setCoverError(false);
                        setChosenCover(coverPreview);
                        setOpened(true);
                    }}>{art.choose}</button>}
            </div>
            <div hidden={!opened}>
                <p className="my-2 text-xs opacity-75">{onApply ? action.note : copy.note}</p>
                {source && <p className="mb-2 text-xs">{source}</p>}
                <div className="grid gap-2 sm:grid-cols-2">
                    {fields.map(field => (
                        <label key={field} className="grid gap-1 text-sm">
                            <span>{copy.labels[field]}</span>
                            {field === 'artist' ? <textarea rows={2} value={values[field]} disabled={saving}
                                className="min-w-0 rounded border border-current/20 bg-transparent p-2 focus-visible:outline"
                                onChange={event => setField(field, event.target.value)} />
                                : <input aria-invalid={invalid(field)} inputMode={field === 'track' || field === 'disc' ? 'numeric' : undefined}
                                    className="min-w-0 rounded border border-current/20 bg-transparent p-2 focus-visible:outline"
                                    value={values[field]} disabled={saving} onChange={event => setField(field, event.target.value)} />}
                        </label>
                    ))}
                </div>
                <p className="mt-1 text-xs opacity-70">{action.credits}</p>
                {onApply && <label className="my-2 grid gap-1 text-sm">
                    <span>{pickCover}</span>
                    <input type="file" accept="image/png,image/jpeg,.png,.jpg,.jpeg" disabled={saving}
                        className="w-full max-w-full text-xs"
                        onChange={event => {
                            const file = event.currentTarget.files?.[0];
                            event.currentTarget.value = '';
                            if (file) void selectLocalImage(file);
                        }} />
                </label>}
                {coverError && <p role="alert" className="mt-2 text-sm">{rejectedCover}</p>}
                {hasInvalid && <p role="status" className="mt-2 text-sm">{copy.invalid}</p>}
                {error && <p role="alert" className="mt-2 text-sm">{action.failure}</p>}
                <dl className="mt-3 grid grid-cols-2 gap-2 whitespace-pre-line break-words text-sm">
                    <div><dt className="font-semibold">{copy.before}</dt>{fields.map(field => <dd key={field}>{copy.labels[field]}: {current[field] || '—'}</dd>)}</div>
                    <div><dt className="font-semibold">{copy.after}</dt>{fields.map(field => <dd key={field}>{copy.labels[field]}: {invalid(field) ? '—' : values[field].trim() || '—'}</dd>)}</div>
                </dl>
                {chosenCover !== undefined && <div className="mt-3 grid grid-cols-2 gap-2 text-sm">
                    <figure><figcaption>{copy.before}</figcaption>{currentCover && <img src={currentCover} alt="" className="h-24 w-24 rounded object-contain" />}</figure>
                    <figure><figcaption>{chosenCover ? localImage ? localCaption : art.caption : art.fallback}</figcaption>
                        {chosenCover && ('source' in chosenCover ? localUrl && <img src={localUrl} alt={localCaption} className="h-24 w-24 rounded object-contain" />
                            : <img src={chosenCover.url} alt={art.caption} className="h-24 w-24 rounded object-contain" />)}
                    </figure>
                </div>}
                <div className="mt-3 flex flex-wrap gap-2">
                    {onApply && hasLibraryCover && <button type="button" disabled={saving || coverLoading || chosenCover === null}
                        className="rounded border border-current/20 px-3 py-1.5 text-sm disabled:opacity-40"
                        onClick={() => { setCoverError(false); setChosenCover(null); }}>{art.restore}</button>}
                    <button type="button" disabled={saving || coverLoading || chosenCover === undefined && !Object.keys(edits).length && !Object.keys(imported).length}
                        onClick={() => { setEdits({}); setImported({}); setSource(''); setError(false); setCoverError(false); setChosenCover(undefined); }}
                        className="rounded border border-current/20 px-3 py-1.5 text-sm disabled:opacity-40">{copy.reset}</button>
                    {onApply && <button type="button" disabled={saving || coverLoading || !hasChanges || hasInvalid}
                        className="rounded bg-blue-600 px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-40"
                        onClick={() => void apply()}>{action.apply}</button>}
                </div>
                {onApply && <Id3WritebackAction draft={values} disabled={saving || hasInvalid} language={language} />}
            </div>
        </section>
    );
}
