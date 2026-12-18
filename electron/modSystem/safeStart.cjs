// electron/modSystem/safeStart.cjs
// The start note, and the two questions asked when mods may be what keeps the
// app from working.
//
// A mod's code runs inside the app. One that freezes or crashes it while the
// app starts would do so again on every start, and the switch that turns the
// mod off is inside the app. So a note is written to disk when mods begin to
// start, and taken up again when the window reports that every client has
// started and the first screen is up. A note that is still there at the next
// start means that start never got to its end: Folia then asks, before any mod
// code runs, whether to start without mods this time.
//
// Only a start that went wrong is to leave the note: the app killed, crashed
// or stuck. Leaving the app the normal way while the start is merely not over
// yet (a slow mod takes seconds) takes the note up too. What tells the two
// apart on the way out is the page itself: while the start is under way it
// says once a second that it is answering. A page that has gone quiet may be
// stuck on a mod, and then the note stays, also when the user gets out through
// the tray or the system shuts down. It stays as well when the page failed to
// load or its process ended in this run.
//
// A note that cannot be removed (a locked file, a folder that refuses) is
// written off in a second file by the time it carries, so the same note is not
// read as a failed start at every start from then on.
//
// The second question is for a window that stops answering while mods run: keep
// waiting, or reopen the window without mods.
//
// Both answers hold for this run of the app only and write no setting. Both
// questions are native dialogs of the main process: the first comes before the
// page has drawn anything, the second when the page cannot draw.

'use strict';

const fs = require('fs');
const path = require('path');

const NOTE_FILE = 'mod-start-note.json';
// Which note was written off because it could not be removed: { startedAt }.
const WRITTEN_OFF_FILE = 'mod-start-note-written-off.json';
// The page says it is answering once a second while the start is under way
// (src/mods/runtime/mainWindowStart.ts). Quiet for longer than this, it may be stuck.
const PAGE_QUIET_LIMIT_MS = 3000;

// Native dialog copy. The main process cannot reach the renderer's i18n bundle,
// so the four shipped locales are mirrored here, as for the trust dialog.
const SAFE_START_LOCALE = {
    'zh-TW': {
        startMessage: 'Folia 上次未能完成啟動。',
        startDetail: '這可能是模組所造成的。您要在本次不載入模組並啟動 Folia 嗎？此選擇僅適用於本次啟動，不會變更設定。下次開啟 Folia 時，模組會照常載入。',
        startWithout: '這次不帶模組啟動',
        startAsUsual: '照常啟動',
        stuckMessage: 'Folia 的視窗沒有回應。',
        stuckDetail: '可能有模組未回應。您可以繼續等待，或在不載入模組的情況下重新開啟視窗。此選擇僅適用於本次，不會變更設定。下次開啟 Folia 時，模組會照常載入。',
        stuckWait: '繼續等待',
        stuckReopen: '不帶模組重新開啟',
    },
    en: {
        startMessage: 'Folia did not finish starting last time.',
        startDetail: 'A mod may have caused it. Start without mods this time? This is for this time only: no setting changes, and mods start as usual the next time Folia opens.',
        startWithout: 'Start without mods',
        startAsUsual: 'Start as usual',
        stuckMessage: 'The Folia window has stopped answering.',
        stuckDetail: 'A mod may be stuck. You can keep waiting, or reopen the window without mods. Reopening is for this time only: no setting changes, and mods start as usual the next time Folia opens.',
        stuckWait: 'Keep waiting',
        stuckReopen: 'Reopen without mods',
    },
    ja: {
        startMessage: '前回、Folia の起動が完了しませんでした。',
        startDetail: 'モジュールが原因の可能性があります。今回はモジュールを使用せずに起動しますか？この選択は今回のみ適用されます。設定は変更されず、次回はモジュールが通常どおり起動します。',
        startWithout: 'モジュールなしで起動',
        startAsUsual: '通常どおり起動',
        stuckMessage: 'Folia のウィンドウが応答していません。',
        stuckDetail: 'モジュールの処理が停止している可能性があります。このままお待ちいただくか、モジュールを使用せずにウィンドウを開き直せます。この選択は今回のみ適用されます。設定は変更されず、次回はモジュールが通常どおり起動します。',
        stuckWait: '待機を続ける',
        stuckReopen: 'モジュールなしで開き直す',
    },
    ko: {
        startMessage: '지난번에 Folia가 시작을 완료하지 못했습니다.',
        startDetail: '모듈이 원인일 수 있습니다. 이번에는 모듈 없이 시작하시겠습니까? 이 선택은 이번에만 적용되며 설정은 변경되지 않습니다. 다음에 Folia를 열면 모듈이 평소대로 시작됩니다.',
        startWithout: '모듈 없이 시작',
        startAsUsual: '평소대로 시작',
        stuckMessage: 'Folia 창이 응답하지 않습니다.',
        stuckDetail: '모듈이 응답하지 않는 것일 수 있습니다. 계속 기다리거나 모듈 없이 창을 다시 여실 수 있습니다. 이 선택은 이번에만 적용되며 설정은 변경되지 않습니다. 다음에 Folia를 열면 모듈이 평소대로 시작됩니다.',
        stuckWait: '계속 기다리기',
        stuckReopen: '모듈 없이 다시 열기',
    },
};

/*
 * `directory` is where the note lives (the app's userData). `dialog` is
 * Electron's; `getLocaleKey` and `getWindow` may be absent or throw.
 */
const createSafeStart = ({ directory, dialog, getLocaleKey, getWindow }) => {
    const notePath = path.join(directory, NOTE_FILE);
    const writtenOffPath = path.join(directory, WRITTEN_OFF_FILE);
    // This run wrote a note and it is still down.
    let noteDown = false;
    // When the window's page last said it was answering during this start; null before it began.
    let pageHeardAt = null;
    // The window's page failed to load, or its process ended, in this run.
    let pageFailed = false;

    const readJson = (file) => {
        try {
            return JSON.parse(fs.readFileSync(file, 'utf8'));
        } catch {
            return null;
        }
    };

    // What tells one note from another: when its start began. A note without it (empty, made by hand) has ''.
    const noteStamp = () => {
        const note = readJson(notePath);
        return note && typeof note.startedAt === 'string' ? note.startedAt : '';
    };

    const locale = () => {
        try {
            const key = typeof getLocaleKey === 'function' ? getLocaleKey() : null;
            return Object.hasOwn(SAFE_START_LOCALE, key) ? SAFE_START_LOCALE[key] : SAFE_START_LOCALE.en;
        } catch {
            return SAFE_START_LOCALE.en;
        }
    };

    const show = async (win, options) => {
        const result = win && !win.isDestroyed()
            ? await dialog.showMessageBox(win, options)
            : await dialog.showMessageBox(options);
        return result.response;
    };

    /**
     * Whether the note of an earlier start is still there: that start never got to its end.
     * A note that was written off (it could not be removed) does not count.
     */
    const isNoteLeft = () => {
        try {
            if (!fs.existsSync(notePath)) {
                return false;
            }
        } catch {
            return false;
        }
        const writtenOff = readJson(writtenOffPath);
        return !(writtenOff && writtenOff.startedAt === noteStamp());
    };

    /** Mods begin to start. Written at once, so it is on disk if the app dies in the next moment. */
    const writeNote = () => {
        try {
            fs.mkdirSync(directory, { recursive: true });
            fs.writeFileSync(notePath, JSON.stringify({ startedAt: new Date().toISOString() }));
            noteDown = true;
        } catch (error) {
            // Without the note the next start simply does not ask.
            console.warn('[Mods] Could not write the start note', error);
        }
    };

    /** The start got to its end, the app is left the normal way, or the note was answered. */
    const clearNote = () => {
        noteDown = false;
        try {
            fs.rmSync(notePath, { force: true });
        } catch (error) {
            console.warn('[Mods] Could not remove the start note; writing it off instead', error);
            // It stays on disk. Written off by the time it carries, or every start from now on
            // would read it as a start that did not finish and ask.
            try {
                fs.writeFileSync(writtenOffPath, JSON.stringify({ startedAt: noteStamp() }));
            } catch (writeError) {
                console.warn('[Mods] Could not write the start note off either', writeError);
            }
            return;
        }
        try {
            // No note is left, so none is written off any more.
            fs.rmSync(writtenOffPath, { force: true });
        } catch {
            // It only matters while a note with the same time exists.
        }
    };

    /** This run's note stays where it is, whatever is reported from now on: a start with mods never got to its end. */
    const leaveNote = () => {
        noteDown = false;
    };

    /** The window's page says it is answering: once a second while its start is under way. */
    const notePageAnswering = () => {
        pageHeardAt = Date.now();
    };

    /**
     * The window's page did not load, or its process ended (a crash, a kill from outside). While
     * this run's note is down that is a start that went wrong, whatever the page said before and
     * whatever a page loaded in its place says after: only the end of a start takes the note up.
     */
    const notePageFailed = () => {
        pageFailed = true;
    };

    /**
     * The app is being left the normal way (quit by the user, the system shutting down, a restart
     * for an update, the window closed where that leaves the app running). A start that is merely
     * not over yet did not go wrong, so this run's note is taken up. It stays when the page has
     * begun starting the mods and has since gone quiet (it may be stuck on one, and that is what
     * the note is for), and when the page failed in this run (`notePageFailed`).
     */
    const noteNormalQuit = () => {
        if (!noteDown || pageFailed) {
            return;
        }
        if (pageHeardAt !== null && Date.now() - pageHeardAt > PAGE_QUIET_LIMIT_MS) {
            return;
        }
        clearNote();
    };

    /**
     * Asks whether to start without mods this time. Resolves true for "without".
     * Closing the dialog counts as "without": that start is the one that cannot
     * go wrong the same way again.
     */
    const askStartWithoutMods = async () => {
        const text = locale();
        let win = null;
        try {
            win = typeof getWindow === 'function' ? getWindow() : null;
        } catch {
            win = null;
        }
        const response = await show(win, {
            type: 'warning',
            message: text.startMessage,
            detail: text.startDetail,
            buttons: [text.startWithout, text.startAsUsual],
            defaultId: 0,
            cancelId: 0,
            noLink: true,
        });
        return response !== 1;
    };

    /**
     * Asks, for a window that stopped answering, whether to reopen it without
     * mods. Resolves true for "reopen". Waiting is the default, and what an
     * aborted `signal` (the window answers again) comes out as.
     */
    const askReopenWithoutMods = async (win, signal) => {
        const text = locale();
        const response = await show(win, {
            type: 'warning',
            message: text.stuckMessage,
            detail: text.stuckDetail,
            buttons: [text.stuckWait, text.stuckReopen],
            defaultId: 0,
            cancelId: 0,
            noLink: true,
            signal,
        });
        return response === 1;
    };

    return {
        isNoteLeft,
        writeNote,
        clearNote,
        leaveNote,
        notePageAnswering,
        notePageFailed,
        noteNormalQuit,
        askStartWithoutMods,
        askReopenWithoutMods,
    };
};

module.exports = { createSafeStart, NOTE_FILE, WRITTEN_OFF_FILE, PAGE_QUIET_LIMIT_MS };
