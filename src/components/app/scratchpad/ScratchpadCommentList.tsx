import React, { memo, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pencil, Trash2 } from 'lucide-react';
import { formatNoteAt, sortComments, type SongNoteComment, type SongNoteSort } from '../../song-notes/songNotesModel';
import { eraseSongComment, rewriteSongComment } from '../../song-notes/songNoteActions';

// src/components/app/scratchpad/ScratchpadCommentList.tsx
// 「評論」頁收起面板裡的評論列表（設計稿 G 組 Comments）：掛著時刻的評論前面一塊點綴色的時間塊（點了跳過去，只在看的是正在播的那首時能點），
// 普通評論前面一個「記號。懸停出現編輯、刪除；編輯就地換成輸入框（Enter 儲存、Shift + Enter 換行、Esc 放棄），
// 刪除點兩下（第二下前寫明）。按時間軸排時，沒掛時刻的單列一段，組頭「沒掛時刻的」。

const DELETE_CONFIRM_MS = 3000;

type ItemProps = {
    comment: SongNoteComment;
    /** 時間塊能不能點（看的是正在播的那首）。 */
    canSeek: boolean;
    onSeek: (at: number) => void;
};

const CommentItem: React.FC<ItemProps> = memo(({ comment, canSeek, onSeek }) => {
    const { t, i18n } = useTranslation();
    const [editing, setEditing] = useState(false);
    const [draft, setDraft] = useState(comment.text);
    const [confirming, setConfirming] = useState(false);
    const inputRef = useRef<HTMLTextAreaElement>(null);
    // Esc 放棄之後輸入框卸掉時可能還會來一下 blur：那一下不存。
    const cancelledRef = useRef(false);

    useEffect(() => {
        if (!confirming) return;
        const timer = window.setTimeout(() => setConfirming(false), DELETE_CONFIRM_MS);
        return () => window.clearTimeout(timer);
    }, [confirming]);
    useEffect(() => {
        if (!editing) return;
        const input = inputRef.current;
        input?.focus();
        input?.setSelectionRange(input.value.length, input.value.length);
    }, [editing]);

    const startEdit = () => {
        cancelledRef.current = false;
        setDraft(comment.text);
        setEditing(true);
    };
    const save = () => {
        if (cancelledRef.current) return;
        cancelledRef.current = true;
        setEditing(false);
        const next = draft.trim();
        // 把一條沒掛時刻的評論改空：當作放棄這次修改，不悄悄刪掉整條（刪要走兩下確認的刪除鈕）。
        if (!next && comment.at === undefined) return;
        if (next !== comment.text) void rewriteSongComment(comment.id, draft);
    };
    const handleKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
        if (event.nativeEvent.isComposing) return;
        if (event.key === 'Enter' && !event.shiftKey) {
            event.preventDefault();
            save();
        } else if (event.key === 'Escape') {
            // 只放棄這次修改，不收起抽屜。
            event.preventDefault();
            cancelledRef.current = true;
            setEditing(false);
        }
    };
    const handleDelete = () => {
        if (!confirming) {
            setConfirming(true);
            return;
        }
        setConfirming(false);
        void eraseSongComment(comment.id);
    };

    const written = new Intl.DateTimeFormat(i18n.language, { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
        .format(comment.createdAt);
    const at = comment.at;
    return (
        <li className={`scratchpad-comment${at !== undefined ? ' is-timed' : ''}${editing ? ' is-editing' : ''}`} data-comment-id={comment.id}>
            {at !== undefined ? (
                canSeek ? (
                    <button type="button" className="scratchpad-comment-at" title={t('songNotes.seekTo', { at: formatNoteAt(at) })} onClick={() => onSeek(at)}>
                        {formatNoteAt(at)}
                    </button>
                ) : (
                    <span className="scratchpad-comment-at">{formatNoteAt(at)}</span>
                )
            ) : (
                <span className="scratchpad-comment-quote" aria-hidden="true">「</span>
            )}
            <div className="scratchpad-comment-body">
                {editing ? (
                    <textarea
                        ref={inputRef}
                        className="scratchpad-comment-edit"
                        value={draft}
                        rows={Math.min(6, Math.max(2, draft.split('\n').length))}
                        aria-label={t('songNotes.edit')}
                        onChange={event => setDraft(event.target.value)}
                        onKeyDown={handleKeyDown}
                        onBlur={save}
                    />
                ) : (
                    <p className={`scratchpad-comment-text${comment.text ? '' : ' is-empty'}`}>
                        {comment.text || t('songNotes.markOnlyShort')}
                    </p>
                )}
                <span className="scratchpad-comment-when">
                    {written}
                    {comment.editedAt !== undefined && ` · ${t('songNotes.edited')}`}
                </span>
            </div>
            {!editing && (
                <span className="scratchpad-comment-actions">
                    <button type="button" className="scratchpad-icon-button" title={t('songNotes.edit')} aria-label={t('songNotes.edit')} onClick={startEdit}>
                        <Pencil aria-hidden="true" />
                    </button>
                    <button
                        type="button"
                        className={`scratchpad-icon-button${confirming ? ' is-confirming' : ''}`}
                        title={confirming ? t('songNotes.confirmDelete') : t('songNotes.delete')}
                        aria-label={confirming ? t('songNotes.confirmDelete') : t('songNotes.delete')}
                        onClick={handleDelete}
                    >
                        <Trash2 aria-hidden="true" />
                        {confirming && <span>{t('songNotes.confirmDelete')}</span>}
                    </button>
                </span>
            )}
        </li>
    );
});
CommentItem.displayName = 'CommentItem';

type ScratchpadCommentListProps = {
    comments: readonly SongNoteComment[];
    sort: SongNoteSort;
    canSeek: boolean;
    onSeek: (at: number) => void;
    /** 新寫的那一條：滾過去。 */
    scrollToId: string | null;
};

const ScratchpadCommentList: React.FC<ScratchpadCommentListProps> = ({ comments, sort, canSeek, onSeek, scrollToId }) => {
    const { t } = useTranslation();
    const listRef = useRef<HTMLDivElement>(null);
    const sorted = sortComments(comments, sort);
    const firstUntimed = sort === 'timeline' ? sorted.findIndex(comment => comment.at === undefined) : -1;
    const hasTimed = sorted.some(comment => comment.at !== undefined);

    // 剛寫的那條滾到眼前，只滾一次：之後庫裡別的變動（打標籤、改舊評論、別的視窗寫入）重讀列表，不再把使用者拉回去。
    const scrolledRef = useRef<string | null>(null);
    useEffect(() => {
        if (!scrollToId || scrolledRef.current === scrollToId) return;
        const item = listRef.current?.querySelector(`[data-comment-id="${CSS.escape(scrollToId)}"]`);
        if (!item) return;
        scrolledRef.current = scrollToId;
        item.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }, [scrollToId, comments]);

    if (comments.length === 0) {
        return <p className="scratchpad-comments-none">{t('songNotes.noComments')}</p>;
    }
    return (
        <div ref={listRef} className="scratchpad-comment-scroll">
            <ul className="scratchpad-comment-list" aria-label={t('songNotes.listLabel')}>
                {sorted.map((comment, index) => (
                    <React.Fragment key={comment.id}>
                        {index === firstUntimed && hasTimed && (
                            <li className="scratchpad-comment-divider" aria-hidden="true">{t('songNotes.untimedGroup')}</li>
                        )}
                        <CommentItem comment={comment} canSeek={canSeek} onSeek={onSeek} />
                    </React.Fragment>
                ))}
            </ul>
        </div>
    );
};

export default ScratchpadCommentList;
