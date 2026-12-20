import type { LibraryLoginCompletion, LibraryLoginSessionSnapshot } from '../../library/core/account/account.contract';
import { isLoginUnderWay } from '../../library/core/account/accountRules';
import type { OnlineProviderId, ProviderAccountSummary } from '../../types/onlineMusic';
import { rowStatus } from './platformRows';
import { rowLeadsTo, type RowLead } from './window/loginView';

// src/components/login/loginHostState.ts
// 登入視窗背後的決定，不帶 React：選中了哪一行、它通向什麼，和每一個要等的回答回來之後做什麼。登入本身（取碼、
// 輪詢、失敗的情況、登入方式）在賬戶 controller 裡（library/core/account/providerAccountController.service.ts）：視窗是
// 唯一開始登入的地方，選中一行就開始，換一行、關窗就停。LoginHost.tsx 把這裡接到 controller 和視窗的開關上；
// 這裡只認交進來的那幾樣（LoginHostPorts），所以每一種先後順序都可以在測試裡擺出來。
//
// 規矩只有一條，叫「這一輪」：選中一行、視窗關掉、host 卸下，都結束上一輪。一個回答（切換、退出）回來時，
// 問它的那一輪已經結束了，就什麼都不做：不關窗，不改狀態。登入確認之後讀到賬號的那個回答由 controller 認領
// （換了一行、關了窗，controller 那一次登入就已經停下，不會再報完成）。

export interface LoginHostState {
    /** 選中的那一行，和它通向什麼（'sign-in'：登入走到哪一步看 controller 的登入會話）。 */
    chosen: { providerId: OnlineProviderId; lead: RowLead } | null;
    /**
     * 賬號讀到了，登入成功的動畫正在放：視窗留著，到動畫讓它走才關（done/loginDoneFrame.ts）。
     * 應用自己的狀態不等它：賬號讀到的那一刻就在用了。
     */
    done: boolean;
}

/** host 向外面要的東西。每一樣都在用的那一刻才問，拿到的是那一刻的。 */
export interface LoginHostPorts {
    rows(): readonly ProviderAccountSummary[];
    /** controller 此刻的登入會話（沒有是 null）。 */
    login(): LibraryLoginSessionSnapshot | null;
    /** 開始這個平臺的登入（controller 的 startLogin：先停下正在進行的那一次）。 */
    startLogin(providerId: OnlineProviderId): void;
    /** 停下正在進行的登入（controller 的 closeLogin）。 */
    closeLogin(): void;
    /** 這個平臺用表單登入（provider 聲明瞭 getLoginForm）：選中時不自動開始登入，視窗給表單。 */
    hasLoginForm(providerId: OnlineProviderId): boolean;
    /**
     * 提交表單登入（controller 的 submitFormLogin：提交 → 讀賬號 → 報完成）；提交失敗時 reject。`methodId`：
     * 提交的是這一種登入方式自帶的表單。
     */
    submitForm(providerId: OnlineProviderId, values: Record<string, string>, methodId?: string): Promise<LibraryLoginCompletion>;
    /** 關掉視窗：視窗只有這一個關法（loginWindowStore 的 closeLoginWindow）。 */
    closeWindow(): void;
    /** 讀到賬號之後放不放登入成功的動畫：動效關著就不放，視窗當場關。 */
    playsDone(): boolean;
    /** 切到這個平臺，回切沒切成；此刻切不了是 null。 */
    switchTo(providerId: OnlineProviderId): Promise<boolean> | null;
    /** 退出這個平臺的登入，回它是不是真的退出了（用的人可以在確認框裡取消）；此刻退不了是 null。 */
    signOut(providerId: OnlineProviderId): Promise<boolean> | null;
    /** 開啟這個平臺的配置清單（controller 的 openSetup：先停下正在進行的登入）。 */
    openSetup(providerId: OnlineProviderId): void;
}

const NOTHING_CHOSEN: LoginHostState = { chosen: null, done: false };

export const createLoginHostState = (ports: LoginHostPorts) => {
    let state = NOTHING_CHOSEN;
    let turn = 0;
    let open = false;
    // 選中的這一行的登入確認過（這一輪裡）：之後它變成已登入是這一次登入讀到的賬號，等完成的那一聲。
    let confirmedSeen = false;
    const listeners = new Set<() => void>();
    const set = (next: LoginHostState): void => {
        state = next;
        listeners.forEach(listener => listener());
    };

    /** 等一個回答，回來時還是問它的那一輪才做 `act`。回的 promise 在做完（或者決定不做）之後落定。 */
    const after = <T>(asked: Promise<T>, act: (answer: T) => void): Promise<void> => {
        const asking = turn;
        return asked.then(answer => {
            if (asking === turn) act(answer);
        });
    };

    const loginFor = (providerId: OnlineProviderId): LibraryLoginSessionSnapshot | null => {
        const login = ports.login();
        return login && login.providerId === providerId ? login : null;
    };

    /**
     * 選中一行：已登入的、不用登入的顯示那一幅（正在進行的登入停下）；要登入的當場開始它的登入。
     * 不能選的行、和正在登入著的那一行自己，什麼都不做；登入成功的動畫放著的時候也不做（要走就關窗）；
     * 視窗關著的時候也不做：關了之後再開始的登入，下一次關窗停不下它。
     */
    const choose = (providerId: OnlineProviderId): void => {
        const summary = ports.rows().find(row => row.providerId === providerId);
        const lead = summary ? rowLeadsTo(rowStatus(summary)) : null;
        if (!open || !lead || state.done) return;
        if (state.chosen?.providerId === providerId && state.chosen.lead === lead) {
            // 已經選中、通向的也還是那一幅的行：什麼都沒有變，這一輪不結束（它等著的切換、退出回來還作數）。
            if (lead !== 'sign-in') return;
            const login = loginFor(providerId);
            if (login && isLoginUnderWay(login.phase)) return;
        }
        turn += 1;
        confirmedSeen = false;
        set({ chosen: { providerId, lead }, done: false });
        if (lead === 'sign-in') {
            // 表單式登入平臺（如賬號密碼類）：選中即顯示錶單，不自動開始登入；關掉上一個平臺的掃碼會話。
            if (ports.hasLoginForm(providerId)) ports.closeLogin();
            else ports.startLogin(providerId);
        } else {
            ports.closeLogin();
        }
    };

    /** 為選中的那個平臺問一件事；答的是「成了」、而且回來時還是問它的那一輪，才做 `then`。 */
    const forChosen = (ask: (providerId: OnlineProviderId) => Promise<boolean> | null, then: () => void): void => {
        const asked = state.chosen ? ask(state.chosen.providerId) : null;
        if (asked) void after(asked, yes => { if (yes) then(); });
    };

    return {
        subscribe: (listener: () => void) => {
            listeners.add(listener);
            return () => { listeners.delete(listener); };
        },
        getState: (): LoginHostState => state,
        choose,

        /** 切到選中的平臺；切成了就關窗。 */
        switchToChosen: (): void => forChosen(providerId => ports.switchTo(providerId), () => ports.closeWindow()),
        /** 退出選中的平臺的登入；真的退出了才關窗，在確認框裡點了取消視窗留著。 */
        signOutChosen: (): void => forChosen(providerId => ports.signOut(providerId), () => ports.closeWindow()),
        /** 開啟選中的平臺的配置清單（賬號那一幅的按鈕）。 */
        openSetupChosen: (): void => {
            if (open && state.chosen?.lead === 'account' && !state.done) ports.openSetup(state.chosen.providerId);
        },

        /**
         * 視窗打開了一次：給了平臺就選中它，沒給就什麼都不選、什麼都不開始。要直接到配置清單（`intent`）而這個平臺
         * 已經登入著：選中之後開啟它的清單；沒登入就照常登入。
         */
        opened(providerId: OnlineProviderId | null, intent: 'setup' | null = null): void {
            turn += 1;
            open = true;
            confirmedSeen = false;
            ports.closeLogin();
            set(NOTHING_CHOSEN);
            if (providerId) choose(providerId);
            if (providerId && intent === 'setup' && state.chosen?.providerId === providerId && state.chosen.lead === 'account') {
                ports.openSetup(providerId);
            }
        },

        /**
         * 視窗關了（不管是誰關的），或者 host 卸下了：這一輪結束，正在進行的登入停下（keyed 取消）。
         * 畫面留到視窗淡出，下一次開啟時再清。
         */
        closed(): void {
            if (!open) return;
            open = false;
            turn += 1;
            ports.closeLogin();
        },

        /**
         * 表單登入提交了：表單登入沒有會話，也就沒有「確認了」那一步，提交就當作確認——之後這一行變成已登入，
         * 是這一次登入讀到的賬號，等完成的那一聲（不然 rowsChanged 會先把視窗換成賬號那一幅，完成被丟掉）。
         * 提交失敗、而且還是這一輪，確認作廢。
         */
        submitForm(providerId: OnlineProviderId, values: Record<string, string>, methodId?: string): Promise<LibraryLoginCompletion> {
            const chosen = state.chosen;
            const asking = turn;
            if (open && chosen?.providerId === providerId && chosen.lead === 'sign-in') confirmedSeen = true;
            const submitted = methodId === undefined ? ports.submitForm(providerId, values) : ports.submitForm(providerId, values, methodId);
            return submitted.catch((error: unknown) => {
                if (asking === turn) confirmedSeen = false;
                throw error;
            });
        },

        /** controller 的登入會話變了：選中的這一行的登入確認了，記下來。 */
        loginChanged(): void {
            const login = state.chosen ? loginFor(state.chosen.providerId) : null;
            if (open && login?.phase === 'confirmed') confirmedSeen = true;
        },

        /**
         * 平臺那一列變了。選中的這一行在登入途中變成了已登入、而它的登入並沒有確認過：那是更早的一次登入（關窗之前
         * 確認的）晚到的賬號。這一行已經登入了：這一次登入停下，這一行改成賬號那一幅。不放動畫，也不關窗。
         */
        rowsChanged(): void {
            const chosen = state.chosen;
            if (!open || !chosen || chosen.lead !== 'sign-in' || state.done || confirmedSeen) return;
            const summary = ports.rows().find(row => row.providerId === chosen.providerId);
            if (!summary || rowStatus(summary) !== 'signed-in') return;
            const login = loginFor(chosen.providerId);
            if (login?.phase === 'confirmed') return;
            turn += 1;
            ports.closeLogin();
            set({ chosen: { providerId: chosen.providerId, lead: 'account' }, done: false });
        },

        /**
         * controller 報了一次登入的結局（每一聲只報一次）。是選中的這一行這一輪的登入、賬號讀到了（切沒切過去都算）：
         * 放登入成功的動畫（視窗留到動畫讓它走），動效關著就當場關窗。沒讀到賬號視窗留著，說沒讀到。
         */
        completed(completion: LibraryLoginCompletion): void {
            const chosen = state.chosen;
            if (!open || state.done || !chosen || chosen.lead !== 'sign-in' || chosen.providerId !== completion.providerId) return;
            if (completion.outcome === 'refresh-failed') return;
            if (ports.playsDone()) set({ ...state, done: true });
            else ports.closeWindow();
        },

        /** 動畫放完了，或者被跳過了（讀到賬號之後關窗）：它不再畫。視窗由呼叫的人關。 */
        doneEnded(): void {
            if (state.done) set({ ...state, done: false });
        },

        /**
         * 動效的開關變了。動畫放著的時候被關掉：沒有人再畫它，也就沒有人來說它放完了，所以當場結束，
         * 視窗照常關。別的時候什麼都不做。
         */
        motionChanged(): void {
            if (!state.done || ports.playsDone()) return;
            set({ ...state, done: false });
            ports.closeWindow();
        },
    };
};
