import { useState } from 'react';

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

export function LocalMetadataDraft({ current, language }: { current: LocalMetadataFields; language?: string }) {
    const copy = COPY[language ?? 'en'] ?? COPY.en;
    // Only locally typed fields override the baseline; an asynchronous library read
    // can fill artist/album without erasing what was already typed.
    const [edits, setEdits] = useState<Partial<LocalMetadataFields>>({});
    const invalid = (field: Field): boolean => {
        const value = (edits[field] ?? current[field]).trim();
        return field === 'title' ? value.length === 0 : field === 'track' || field === 'disc' ? invalidNumber(value) : false;
    };
    return (
        <details className="rounded-xl border border-current/15 p-3">
            <summary className="cursor-pointer rounded text-sm font-semibold focus-visible:outline">{copy.heading}</summary>
            <p className="my-2 text-xs opacity-75">{copy.note}</p>
            <div className="grid gap-2 sm:grid-cols-2">
                {fields.map(field => (
                    <label key={field} className="grid gap-1 text-sm">
                        <span>{copy.labels[field]}</span>
                        <input
                            aria-invalid={invalid(field)}
                            inputMode={field === 'track' || field === 'disc' ? 'numeric' : undefined}
                            className="min-w-0 rounded border border-current/20 bg-transparent p-2 focus-visible:outline"
                            value={edits[field] ?? current[field]}
                            onChange={event => setEdits(prev => ({ ...prev, [field]: event.target.value }))}
                        />
                    </label>
                ))}
            </div>
            {fields.some(invalid) && <p role="status" className="mt-2 text-sm">{copy.invalid}</p>}
            <dl className="mt-3 grid grid-cols-2 gap-2 break-words text-sm">
                <div><dt className="font-semibold">{copy.before}</dt>{fields.map(field => <dd key={field}>{copy.labels[field]}: {current[field] || '—'}</dd>)}</div>
                <div><dt className="font-semibold">{copy.after}</dt>{fields.map(field => <dd key={field}>{copy.labels[field]}: {invalid(field) ? '—' : (edits[field] ?? current[field]).trim() || '—'}</dd>)}</div>
            </dl>
            <button type="button" disabled={!Object.keys(edits).length} onClick={() => setEdits({})}
                className="mt-3 rounded border border-current/20 px-3 py-1.5 text-sm disabled:opacity-40">{copy.reset}</button>
        </details>
    );
}
