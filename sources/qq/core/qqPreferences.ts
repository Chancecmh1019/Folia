import type { FoliumSourcePreference, FoliumSourcePreferences, FoliumText } from '@folia/folium';
import { isQqError, qqError, qqTextKey } from './qqEnv';
import { requestQq } from './qqTransport';

// sources/qq/core/qqPreferences.ts
// QQ 賬號上的「我的音樂偏好」（qq-music-api 3.3.6 的 /user/recommendation-preferences 與 /update）。
// 私人 FM 和每日 30 首共用這一份，所以說明行寫「會影響所有推薦的歌」。分數換算只在這裡：
// 歌曲熟悉度、音樂情緒是三選一，分數 25／50／75；其餘各項是比例，1–99，離 50 不到 5 就算 50（和官方頁一樣）。
// 重置是把各項拉回 50，面板只交改了的項，後端按現有順序把整份寫一次、再讀回確認。

type ChoiceOption = { name: string; words: string };

/** 三選一的兩項：低、中、高三檔的名字（分數依次是 25、50、75），`words` 是官方頁的字。 */
const CHOICES: Readonly<Record<string, { name: string; options: readonly [ChoiceOption, ChoiceOption, ChoiceOption] }>> = {
    10008: {
        name: 'familiarity',
        options: [
            { name: 'familiarityExplore', words: '更探索' },
            { name: 'keep', words: '保持现状' },
            { name: 'familiarityFamiliar', words: '更熟悉' },
        ],
    },
    10009: {
        name: 'mood',
        options: [
            { name: 'moodSad', words: '更伤感' },
            { name: 'keep', words: '保持现状' },
            { name: 'moodHappy', words: '更欢快' },
        ],
    },
};
const CHOICE_SCORES = ['25', '50', '75'] as const;

/** 比例項的名字；不在這裡的 key 用後端給的名字。 */
const RATIO_NAMES: Readonly<Record<string, string>> = {
    10010: 'coverLive',
    10007: 'instrumental',
    10003: 'mandarin',
    10004: 'english',
    10006: 'japanese',
    10005: 'korean',
    10011: 'cantonese',
    10012: 'ai',
};

const DEFAULT_SCORE = 50;
const RATIO_MIN = 1;
const RATIO_MAX = 99;
const SNAP_WITHIN = 4;

const noteOf = (): FoliumText => qqTextKey('preferences.note');

// A known item reads the mod's text; one the backend added since reads its own name.
const labelOf = (name: string | undefined, fallback: string): FoliumText => (
    name ? qqTextKey(`preferences.${name}`) : fallback
);

/** 三選一讀到的分數不一定正好是 25／50／75：按在 50 的哪一邊歸到那一檔。 */
const choiceScoreOf = (score: number): string => (
    score < DEFAULT_SCORE ? CHOICE_SCORES[0] : score > DEFAULT_SCORE ? CHOICE_SCORES[2] : CHOICE_SCORES[1]
);

const itemOf = (key: string, name: string, score: number): FoliumSourcePreference => {
    const choice = Object.hasOwn(CHOICES, key) ? CHOICES[key] : undefined;
    if (choice) {
        return {
            kind: 'choice',
            key,
            label: labelOf(choice.name, name),
            options: CHOICE_SCORES.map((value, at) => ({
                value,
                label: labelOf(choice.options[at].name, choice.options[at].words),
            })),
            value: choiceScoreOf(score),
            defaultValue: String(DEFAULT_SCORE),
        };
    }
    return {
        kind: 'ratio',
        key,
        label: labelOf(Object.hasOwn(RATIO_NAMES, key) ? RATIO_NAMES[key] : undefined, name),
        min: RATIO_MIN,
        max: RATIO_MAX,
        defaultValue: DEFAULT_SCORE,
        snapWithin: SNAP_WITHIN,
        value: Math.min(RATIO_MAX, Math.max(RATIO_MIN, score)),
    };
};

/** 讀賬號的偏好，照後端給的順序；缺欄位的項不要。 */
export const getQqRecommendationPreferences = async (): Promise<FoliumSourcePreferences> => {
    let answer: { profiles?: unknown };
    try {
        answer = await requestQq<{ profiles?: unknown }>('user_recommendation_preferences');
    } catch (error) {
        // 賬號上一項偏好都沒有時，後端回 422（resource.not-found）：這是空的，不是讀失敗。
        if (isQqError(error, 'network') && error.httpStatus === 422) {
            console.info('[QQProvider] preferences:read', { items: 0 });
            return { items: [], note: noteOf() };
        }
        throw error;
    }
    if (!Array.isArray(answer?.profiles)) {
        throw qqError('invalid-response', 'QQMusicApi user_recommendation_preferences answered without profiles');
    }
    const items = answer.profiles.flatMap((profile: any) => {
        const key = typeof profile?.key === 'string' ? profile.key.trim() : '';
        const score = profile?.score;
        if (!key || typeof score !== 'number' || !Number.isFinite(score)) return [];
        const name = typeof profile.name === 'string' && profile.name.trim() ? profile.name.trim() : key;
        return [itemOf(key, name, score)];
    });
    console.info('[QQProvider] preferences:read', { items: items.length });
    return { items, note: noteOf() };
};

/** 改了的項換回分數：三選一是選項的值，比例是整數。對不上的值是呼叫方寫錯了。 */
const scoreOf = (key: string, value: string | number): number => {
    const score = typeof value === 'string' ? Number(value) : value;
    if (!Number.isInteger(score) || score < 0 || score > 100) {
        throw qqError('invalid-response', `QQ preference ${key} has no whole score from 0 to 100`);
    }
    return score;
};

/**
 * 只交改了的項；後端先讀現值、只換這幾項，按現有順序整份寫一次，再讀回核對。
 * 讀回全部對上才算確認；所有項本來就是這個值時後端不寫，也算確認。失敗拋錯，不重送。
 */
export const saveQqRecommendationPreferences = async (
    changes: Record<string, string | number>,
): Promise<{ confirmed: boolean }> => {
    const profiles = Object.entries(changes).map(([key, value]) => ({ key, score: scoreOf(key, value) }));
    if (!profiles.length) return { confirmed: true };
    try {
        const answer = await requestQq<any>('user_recommendation_preferences_update', {}, { profiles });
        const confirmed = answer?.writeAttempted === false || answer?.verified === true;
        console.info('[QQProvider] preferences:saved', { changed: profiles.length, confirmed });
        return { confirmed };
    } catch (error) {
        // 寫已經發出、之後讀回核對失敗：後端回非 2xx，錯誤體裡帶 writeAttempted。賬號上可能已經改了，
        // 按「存了但沒確認」交回，不當成沒存成。
        if (isQqError(error) && (error.cause as { writeAttempted?: unknown } | undefined)?.writeAttempted === true) {
            console.warn('[QQProvider] preferences:saved, read-back failed', error);
            return { confirmed: false };
        }
        console.warn('[QQProvider] preferences:save failed', error);
        throw error;
    }
};
