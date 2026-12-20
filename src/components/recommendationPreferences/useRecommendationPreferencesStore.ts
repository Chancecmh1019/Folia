import { create } from 'zustand';
import { omni } from '../../services/onlineMusic/omni';
import { useOnlineProviderAccountStore } from '../../stores/useOnlineProviderAccountStore';
import type { RecommendationPreferenceEntry, RecommendationPreferences } from '../../types/onlineMusic';
import { changesOf, defaultDraftOf, draftOf, type PreferenceDraft } from './preferenceDraft';

// src/components/recommendationPreferences/useRecommendationPreferencesStore.ts
// 推薦偏好面板的狀態：開啟時讀一次當前賬號的偏好；「儲存」交草稿，「重置」直接交預設值。
// 換了平臺或賬號、讀或存的答覆晚到，都不再寫進面板；同一個賬號同一時間只存一次。存過之後要不要重讀每日推薦，由 omni 通知各處。

/** 偏好屬於誰：已登入的平臺加賬號；沒登入或平臺不支援時是 null。 */
export const currentPreferencesOwner = (): string | null => {
    const { activeProviderId, accounts } = useOnlineProviderAccountStore.getState();
    const account = accounts[activeProviderId];
    if (account?.status !== 'authenticated' || !account.user) return null;
    if (!omni.supportsRecommendationPreferences()) return null;
    return `${activeProviderId}:${String(account.user.id)}`;
};

/** 賬號這一側變了（換平臺、換賬號、登出）的記號：面板開著時它一變就重讀。 */
export const selectPreferencesAccountKey = (state: ReturnType<typeof useOnlineProviderAccountStore.getState>): string => {
    const account = state.accounts[state.activeProviderId];
    return `${state.activeProviderId}:${account?.status ?? 'unknown'}:${account?.user ? String(account.user.id) : ''}`;
};

/** 命令面板裡「偏好設定」出現的條件。 */
export const isRecommendationPreferencesOffered = (): boolean => currentPreferencesOwner() !== null;

/** 平臺聲明瞭這個入口、而且現在能用。 */
export const offersRecommendationPreferencesAt = (entry: RecommendationPreferenceEntry): boolean => (
    isRecommendationPreferencesOffered() && omni.getRecommendationPreferenceEntries().includes(entry)
);

/** 一次儲存的結果：確認了、存了但沒確認、沒有改動、失敗、已經不是這個賬號了、正在存。 */
export type PreferencesSaveOutcome = 'confirmed' | 'unconfirmed' | 'unchanged' | 'failed' | 'stale' | 'busy';

type RecommendationPreferencesState = {
    openTicket: number;
    owner: string | null;
    phase: 'idle' | 'loading' | 'ready' | 'failed';
    preferences: RecommendationPreferences | null;
    draft: PreferenceDraft;
    saving: boolean;
    open: () => Promise<void>;
    setValue: (key: string, value: string | number) => void;
    save: (intent?: 'reset') => Promise<PreferencesSaveOutcome>;
};

const isAbort = (error: unknown): boolean => error instanceof Error && error.name === 'AbortError';

// 儲存屬於賬號，不屬於某次開啟。等寫入結束再讀，避免重開時讀到舊值。
const pendingSaves = new Map<string, Promise<void>>();

export const useRecommendationPreferencesStore = create<RecommendationPreferencesState>((set, get) => ({
    openTicket: 0,
    owner: null,
    phase: 'idle',
    preferences: null,
    draft: {},
    saving: false,

    open: async () => {
        // 每次重新讀取都領一個號，晚到的讀取和儲存按它認出來。
        const mine = get().openTicket + 1;
        const owner = currentPreferencesOwner();
        const pending = owner ? pendingSaves.get(owner) : undefined;
        set({ openTicket: mine, owner, phase: owner ? 'loading' : 'idle', preferences: null, draft: {}, saving: Boolean(pending) });
        if (!owner) return;
        if (pending) {
            await pending;
            if (mine !== get().openTicket || currentPreferencesOwner() !== owner) return;
            set({ saving: false });
        }
        try {
            const preferences = await omni.getRecommendationPreferences();
            if (mine !== get().openTicket || currentPreferencesOwner() !== owner) return;
            console.info('[RecommendationPreferences] read', { items: preferences.items.length });
            set({ phase: 'ready', preferences, draft: draftOf(preferences.items) });
        } catch (error) {
            if (mine !== get().openTicket || currentPreferencesOwner() !== owner || isAbort(error)) return;
            console.warn('[RecommendationPreferences] read failed', error);
            set({ phase: 'failed' });
        }
    },

    setValue: (key, value) => {
        const { preferences, saving } = get();
        if (saving || !preferences?.items.some(item => item.key === key)) return;
        set(state => ({ draft: { ...state.draft, [key]: value } }));
    },

    save: async (intent) => {
        const { openTicket: mine, owner, preferences, draft, saving } = get();
        if (saving || (owner && pendingSaves.has(owner))) return 'busy';
        if (!owner || !preferences || currentPreferencesOwner() !== owner) return 'stale';
        const nextDraft = intent === 'reset' ? defaultDraftOf(preferences.items) : draft;
        const changes = changesOf(preferences.items, nextDraft);
        if (!Object.keys(changes).length) {
            if (intent === 'reset') set({ draft: nextDraft });
            return 'unchanged';
        }
        let finish: () => void = () => undefined;
        pendingSaves.set(owner, new Promise<void>(resolve => { finish = resolve; }));
        set({ saving: true, draft: nextDraft });
        try {
            const result = await omni.saveRecommendationPreferences(changes);
            console.info('[RecommendationPreferences] saved', { changed: Object.keys(changes).length, confirmed: result.confirmed });
            if (currentPreferencesOwner() !== owner) return 'stale';
            // 確認了才把這次的值當成賬號現在的值；沒確認就保持讀到的，改動還在草稿裡。
            if (mine === get().openTicket && result.confirmed) {
                set({
                    preferences: { ...preferences, items: preferences.items.map(item => (
                        Object.hasOwn(changes, item.key) ? { ...item, value: changes[item.key] } as typeof item : item
                    )) },
                });
            }
            return result.confirmed ? 'confirmed' : 'unconfirmed';
        } catch (error) {
            console.warn('[RecommendationPreferences] save failed', error);
            return isAbort(error) || currentPreferencesOwner() !== owner ? 'stale' : 'failed';
        } finally {
            pendingSaves.delete(owner);
            if (mine === get().openTicket) set({ saving: false });
            finish();
        }
    },
}));
