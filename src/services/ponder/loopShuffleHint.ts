import { Lightbulb } from 'lucide-react';
import i18n from '../../i18n/config';
import { usePonderStore } from '../../stores/usePonderStore';
import { dismissStatusChannel, setStatusMessage, useStatusMessageStore } from '../../stores/useStatusMessageStore';

// src/services/ponder/loopShuffleHint.ts
// 連點迴圈按鈕時的「想找隨機播放嗎」提示。
//
// 別的播放器把隨機做成迴圈按鈕上的一檔，於是找隨機的人會在迴圈按鈕上一直點。Folia 沒有隨機
// 模式，所以連點到第三下就彈一條不打斷操作的提示，點它進 queue-shuffle 思索。
// 提示只彈兩次：看過兩次還在點的人，不是在找隨機。
// 湊滿三下後不立刻彈，而是等連點停下（MAX_PRESS_GAP_MS 內沒有新的一下）再彈，
// 否則會被後續每一下點選帶出的迴圈模式 toast 蓋掉。

const HINT_COUNT_STORAGE_KEY = 'folia_loop_shuffle_hint_count';
const PRESSES_TO_TRIGGER = 3;
/** 兩下之間超過這個間隔就不算連點，從頭數。 */
const MAX_PRESS_GAP_MS = 1500;
const MAX_HINT_SHOWS = 2;
const HINT_DURATION_MS = 8000;

export type LoopPressStreak = { count: number; lastAt: number };

/** 記一次按下，返回新的連點狀態和這一下是否湊滿了次數。湊滿後從零重新數。 */
export const advanceLoopPressStreak = (
    streak: LoopPressStreak,
    now: number,
): { streak: LoopPressStreak; triggered: boolean } => {
    const count = now - streak.lastAt <= MAX_PRESS_GAP_MS ? streak.count + 1 : 1;
    return count >= PRESSES_TO_TRIGGER
        ? { streak: { count: 0, lastAt: now }, triggered: true }
        : { streak: { count, lastAt: now }, triggered: false };
};

const readShownCount = (): number => {
    try {
        const value = Number(localStorage.getItem(HINT_COUNT_STORAGE_KEY));
        return Number.isFinite(value) && value > 0 ? value : 0;
    } catch {
        return 0;
    }
};

const writeShownCount = (count: number) => {
    try {
        localStorage.setItem(HINT_COUNT_STORAGE_KEY, String(count));
    } catch {
        // 寫不進去就只在本次會話裡少彈：寧可多彈一次，也不讓按鈕因為儲存失敗出錯。
    }
};

let streak: LoopPressStreak = { count: 0, lastAt: -Infinity };
let shownThisSession = 0;
/** 連點湊滿後掛起的提示：等連點停下才彈，期間任何新的一下都會把它順延。 */
let pendingHintTimer: ReturnType<typeof setTimeout> | null = null;

const clearPendingHint = () => {
    if (pendingHintTimer !== null) {
        clearTimeout(pendingHintTimer);
        pendingHintTimer = null;
    }
};

/**
 * 連點停下之後真正彈提示。開關、教程會話和累計次數在這一刻才判斷，
 * 次數也在 toast 寫進去之後才記，所以被條件擋掉的或還沒呈現的提示不會耗額度。
 */
const presentHint = () => {
    pendingHintTimer = null;
    const ponder = usePonderStore.getState();
    // 關了思索提示的人也不要這條；教程已經開著時更不該再彈。
    if (ponder.ponderHintVisibility === 'off' || ponder.session) {
        return;
    }
    const shown = Math.max(readShownCount(), shownThisSession);
    if (shown >= MAX_HINT_SHOWS) {
        return;
    }
    // 等待期間可能來了錯誤提示或需要使用者確認的常駐提示（如不可用歌曲的跳過確認），不能被這條教程蓋掉。
    const current = useStatusMessageStore.getState().message;
    if (current && (current.persistent || current.type === 'error')) {
        return;
    }

    setStatusMessage({
        type: 'info',
        text: i18n.t('status.loopShuffleHint'),
        actionLabel: i18n.t('status.loopShuffleHintAction'),
        actionIcon: Lightbulb,
        durationMs: HINT_DURATION_MS,
        channel: 'play-mode-hint',
        onAction: () => {
            dismissStatusChannel('play-mode-hint');
            usePonderStore.getState().openPonder('queue-shuffle');
        },
    });
    shownThisSession = shown + 1;
    writeShownCount(shownThisSession);
};

/**
 * 迴圈按鈕每被點一下呼叫一次，必須排在切迴圈之後。只接真實按鈕，命令和快捷鍵切迴圈不算。
 *
 * 切迴圈本身會彈一條模式 toast，而連點時每一下都會彈，湊滿三下就立刻彈提示會被第四下的
 * 模式 toast 蓋掉。所以湊滿只是「掛起」，等 MAX_PRESS_GAP_MS 內沒有新的一下再彈；
 * 掛起期間又點了就重新計時，一整串連點只會合併成一次提示。
 */
export const noteLoopButtonPress = (now = Date.now()) => {
    const next = advanceLoopPressStreak(streak, now);
    streak = next.streak;
    if (!next.triggered && pendingHintTimer === null) {
        return;
    }
    clearPendingHint();
    pendingHintTimer = setTimeout(presentHint, MAX_PRESS_GAP_MS);
};
