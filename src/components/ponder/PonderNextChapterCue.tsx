import React from 'react';
import { ChevronRight } from 'lucide-react';
import { useTranslation } from 'react-i18next';

// src/components/ponder/PonderNextChapterCue.tsx
// 一章播完後，文字那一塊右邊出現的「下一章」按鈕：寫著下一章的名字，點它就過去。
//
// 它出現在剛讀完的那句話旁邊，不蓋住畫面，也不用被關掉 —— 教程的連貫感是它最值錢的東西，
// 每看完一章被一張卡片打斷一次就沒了。不想看可以直接無視。
//
// 按鈕底邊有一條讀條：不點它，條走完也會進下一章。指標一碰到這顆按鈕就取消 ——
// 把指標移過來的人要麼正要點它，要麼是想停下來把字幕讀完，兩種意圖都不該被推走。
// 讀條表示的是時間，所以關了微動效它也照走。
//
// 最後一章沒有下一章可去，同一個位置只留一行「看完了」。

type PonderNextChapterCueProps = {
    /** 下一章的標題；已經是最後一章時為 null。 */
    nextSceneTitle: string | null;
    onNextScene: () => void;
    /** 讀條時長；null 表示這次不自動續播（暫停了，或者已經被取消）。 */
    autoAdvanceMs: number | null;
    onCancelAutoAdvance: () => void;
};

const PonderNextChapterCue: React.FC<PonderNextChapterCueProps> = ({
    nextSceneTitle,
    onNextScene,
    autoAdvanceMs,
    onCancelAutoAdvance,
}) => {
    const { t } = useTranslation();

    if (!nextSceneTitle) {
        return (
            <span data-testid="ponder-chapters-done" className="pd-fade-in text-[13px] leading-9 text-[color:var(--st-t2)]">
                {t('ponder.allChaptersDone')}
            </span>
        );
    }

    return (
        <button
            type="button"
            data-testid="ponder-next-chapter"
            onClick={onNextScene}
            onPointerEnter={onCancelAutoAdvance}
            onFocus={onCancelAutoAdvance}
            className="pd-cue-in pd-t-quick relative inline-flex h-9 max-w-full items-center gap-2 overflow-hidden rounded-[10px] bg-[var(--st-fill)] pl-3 pr-2 text-[13px] text-[color:var(--st-t1)] transition-colors hover:bg-[var(--st-fill2)]"
        >
            <span className="flex-none text-xs text-[color:var(--st-t2)]">
                {autoAdvanceMs !== null ? t('ponder.nextChapterAuto') : t('ponder.nextChapter')}
            </span>
            <b className="min-w-0 truncate font-medium">{nextSceneTitle}</b>
            <ChevronRight size={14} className="flex-none text-[color:var(--st-t2)]" />
            {autoAdvanceMs !== null && (
                <span
                    data-testid="ponder-next-chapter-countdown"
                    aria-hidden="true"
                    className="ponder-next-cue-countdown absolute inset-x-0 bottom-0 h-0.5 bg-[var(--st-accent)]"
                    style={{ animationDuration: `${autoAdvanceMs}ms` }}
                />
            )}
        </button>
    );
};

export default PonderNextChapterCue;
