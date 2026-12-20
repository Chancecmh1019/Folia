import React, { useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pin } from 'lucide-react';
import type { SongResult } from '../../../types';
import { currentTime } from '../../../stores/motionSignals';
import { formatNoteAt } from '../../song-notes/songNotesModel';
import { writeSongComment } from '../../song-notes/songNoteActions';
import { useSongNotesStore } from '../../song-notes/useSongNotesStore';

// src/components/app/scratchpad/ScratchpadCommentComposer.tsx
// 「評論」頁底部的輸入框（設計稿 G 組 Comments）：Enter 記下、Shift + Enter 換行；旁邊一顆「掛在 01:47」的開關
// （只在看的是正在播的那首時能開，開著時這條評論掛在按下 Enter 那一刻的位置）。沒發出去的字是這首歌的草稿（useSongNotesStore.drafts），
// 換歌時留在原來那首上。開關上的時間直接寫進按鈕的字（訂閱 currentTime，秒數變了才寫），不進 React state。

type ScratchpadCommentComposerProps = {
    song: SongResult;
    songKey: string;
    /** 看的就是正在播的那首：能掛時刻。 */
    canPin: boolean;
    /** 記下了一條（列表滾過去）。 */
    onWritten: (id: string) => void;
};

const PinTime: React.FC = () => {
    const ref = useRef<HTMLSpanElement>(null);
    useLayoutEffect(() => {
        let last = -1;
        const write = (value: number) => {
            const second = Math.floor(Math.max(0, value));
            if (second === last || !ref.current) return;
            last = second;
            ref.current.textContent = formatNoteAt(second);
        };
        write(currentTime.get());
        return currentTime.on('change', write);
    }, []);
    return <span ref={ref} className="scratchpad-composer-pin-time" />;
};

const ScratchpadCommentComposer: React.FC<ScratchpadCommentComposerProps> = ({ song, songKey, canPin, onWritten }) => {
    const { t } = useTranslation();
    const draft = useSongNotesStore(state => state.drafts[songKey] ?? '');
    const setDraft = useSongNotesStore(state => state.setDraft);
    const composeNonce = useSongNotesStore(state => state.composeNonce);
    const [pinned, setPinned] = useState(false);
    const [busy, setBusy] = useState(false);
    const inputRef = useRef<HTMLTextAreaElement>(null);
    const pinActive = pinned && canPin;

    // 命令「寫評論」：輸入框接焦點（輸入框掛上之前就要的，掛上時接）。
    // 佈局階段就接：輸入框已經掛上了，不用等下一幀（等一幀要在清理裡取消，StrictMode 跑兩遍時要求已被第一遍領走，第二遍就沒人接了）。
    useLayoutEffect(() => {
        if (!useSongNotesStore.getState().takeCompose()) return;
        inputRef.current?.focus({ preventScroll: true });
    }, [composeNonce]);

    const submit = async () => {
        if (busy) return;
        const text = draft.trim();
        const at = pinActive ? currentTime.get() : null;
        if (!text && at === null) return;
        setBusy(true);
        const result = await writeSongComment(song, text, at);
        setBusy(false);
        if (!result.ok) return;
        // 草稿按歌記：寫完時使用者可能已經換了一首，清的是寫進去的那首。
        useSongNotesStore.getState().setDraft(songKey, '');
        setPinned(false);
        onWritten(result.value.id);
    };

    const handleKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
        if (event.nativeEvent.isComposing) return;
        if (event.key === 'Enter' && !event.shiftKey) {
            event.preventDefault();
            void submit();
        } else if (event.key === 'Escape' && draft) {
            // 有字時 Esc 只是離開輸入框（字留作草稿），不收起抽屜；空著時照常收起。
            event.preventDefault();
            inputRef.current?.blur();
        }
    };

    return (
        <form
            className="scratchpad-composer"
            onSubmit={event => {
                event.preventDefault();
                void submit();
            }}
        >
            <textarea
                ref={inputRef}
                className="scratchpad-composer-input"
                value={draft}
                // 存的那一下（幾毫秒）不收新字：存完會清空草稿，這期間打的字會跟著丟。
                readOnly={busy}
                rows={Math.min(5, Math.max(2, draft.split('\n').length))}
                maxLength={10_000}
                placeholder={t('songNotes.composerPlaceholder')}
                aria-label={t('songNotes.composerLabel')}
                onChange={event => setDraft(songKey, event.target.value)}
                onKeyDown={handleKeyDown}
            />
            <div className="scratchpad-composer-row">
                <button
                    type="button"
                    className={`scratchpad-composer-pin${pinActive ? ' is-on' : ''}`}
                    aria-pressed={pinActive}
                    disabled={!canPin}
                    title={canPin ? t('songNotes.pinHint') : t('songNotes.pinUnavailable')}
                    onClick={() => setPinned(value => !value)}
                >
                    <Pin aria-hidden="true" />
                    <span>{t('songNotes.pinAt')}</span>
                    {canPin && <PinTime />}
                </button>
                <span className="scratchpad-composer-hint">{t('songNotes.composerHint')}</span>
                <button type="submit" className="scratchpad-pill is-solid" disabled={busy || (!draft.trim() && !pinActive)}>
                    {t('songNotes.submit')}
                </button>
            </div>
        </form>
    );
};

export default ScratchpadCommentComposer;
