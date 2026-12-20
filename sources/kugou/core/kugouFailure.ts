import type { FoliumSourceError, FoliumSourceFailureDetail } from '@folia/folium';
import { KUGOU_API_BASE_MISSING, KUGOU_LEGACY_PLAY_INFO_FAILED, extractKugouFailureDetails, type KugouErrorFactory } from './kugouTransport';

// sources/kugou/core/kugouFailure.ts
// 酷狗要播放地址、讀歌單和專輯的歌曲沒有成功時交出的事實（describeFailure）。酷狗自己的錯誤是什麼意思，只在這裡說；
// transport 拋的錯的讀法登入也用（kugouLoginFailure.ts）。
// 宿主交來的錯是它給音源的錯換上音源名之後的那個（一個新物件，message、cause、httpStatus、retryAfterMs 照舊），所以這裡
// 按結構讀：有 `code` 的 Error 是宿主的錯（env.error 做的），別的照原樣。

/** An error the host made for this source (env.error), read by its shape: the host hands back a copy of it. */
const sourceErrorOf = (error: unknown): FoliumSourceError | null => (
    error instanceof Error && typeof (error as { code?: unknown }).code === 'string' ? error as FoliumSourceError : null
);

const causeOf = (error: FoliumSourceError): unknown => (error as { cause?: unknown }).cause;

/** 桌面端的主程序沒能載入 KuGouMusicApi：本地服務沒在跑，不是酷狗出了錯，也不是原因不明。 */
export const isKugouApiUnloaded = (error: unknown): boolean => {
    const found = sourceErrorOf(error);
    return found !== null && extractKugouFailureDetails(causeOf(found)).apiUnloaded === true;
};

// 主程序的 kugouApiBridge.cjs 把 Node 和 axios 的錯寫成 `CODE: message`；沒有 error_code 時，這兩個碼是請求到了時限。
const KUGOU_TIMEOUT_DETAIL = /^(?:ECONNABORTED|ETIMEDOUT)\b/;

/**
 * 桌面端的請求到了時限也沒有回答：別的音質多半也一樣。沒有狀態的是這一邊的請求本身；狀態 502 的是
 * KuGouMusicApi 去問酷狗時到了時限，它把那個錯原樣回了過來。
 */
export const isKugouTimeout = (error: unknown): boolean => {
    const found = sourceErrorOf(error);
    if (!found) return false;
    const { status, errorCode, detail } = extractKugouFailureDetails(causeOf(found));
    return (status === undefined || status === 502) && errorCode === undefined && detail !== undefined && KUGOU_TIMEOUT_DETAIL.test(detail);
};

/** transport 拋的錯（除了連不上時的 TypeError）交出的事實；不是它拋的錯回 null。 */
export const kugouTransportFailure = (error: unknown): {
    case?: 'refused' | 'unknown' | 'unreachable' | 'not-configured'; httpStatus?: number; code?: string; message?: string;
} | null => {
    const found = sourceErrorOf(error);
    if (!found) return null;
    if (found.code === 'unavailable' && found.message === KUGOU_API_BASE_MISSING) return { case: 'not-configured' };
    // Web 端的非 2xx：狀態碼在 transport 寫的那句話裡；回答裡帶著酷狗的 error_code 就是酷狗自己答了話。
    // 要求等多久在錯上（retryAfterMs），共用的規則會讀到它。
    const webStatus = /^KuGouMusicApi request failed: (\d{3})$/.exec(found.message)?.[1];
    if (webStatus) {
        const answered = (causeOf(found) as { errorCode?: unknown } | undefined)?.errorCode;
        return {
            httpStatus: Number(webStatus),
            ...(typeof answered === 'number' ? { case: 'refused' as const, code: String(answered) } : {}),
        };
    }
    // 舊的播放資訊介面：m.kugou.com 自己回的狀態在錯上；沒有狀態的是沒能問到它（連不上）。
    if (found.message.startsWith(KUGOU_LEGACY_PLAY_INFO_FAILED)) {
        return found.httpStatus === undefined ? { case: 'unreachable' } : { httpStatus: found.httpStatus };
    }
    // 桌面端：主程序把酷狗的回答壓成一行 `KuGouApi[...]`，原樣留在 cause 裡。
    const { status, errorCode, detail } = extractKugouFailureDetails(causeOf(found));
    // 沒有 status 的不是酷狗的回答，是這一邊自己出了錯（KuGouMusicApi 連不上時回的是 status 502）。
    // transport 把桌面端的這種錯也記成 network，這裡說明它不算連不上；只有到了時限的那種是連不上。
    if (status === undefined) return isKugouTimeout(found) ? { case: 'unreachable' } : { case: 'unknown' };
    return {
        httpStatus: status,
        // 帶著 error_code 就是酷狗自己答了話，不是連不上。
        ...(errorCode === undefined ? {} : { case: 'refused' as const, code: String(errorCode) }),
        ...(detail ? { message: detail } : {}),
    };
};

/** 酷狗答了話、卻沒有給地址時，錯的 cause：最後一個這樣的回答的 status 和 error_code，和當時有沒有登入。 */
interface KugouNoUrlAnswer {
    status?: unknown;
    errorCode?: unknown;
    signedOut: boolean;
}

// 這種 cause 按物件認（宿主換音源名時 cause 原樣帶過去）。
const noUrlAnswers: WeakSet<object> = new WeakSet();

// 酷狗答了話，卻沒有給地址：最後一個這樣的回答的 status 和 error_code 留在 cause 上。
// 酷狗的文件和程式碼裡都沒有說哪個碼是要會員、沒有版權或者限地區，所以只引不分。`signedOut`：沒有登入的賬號，
// 而酷狗只是沒給地址：登入後可能能放（文件沒說更多，所以只是可能）。
export const kugouNoUrlError = (
    error: KugouErrorFactory,
    answer: { status?: unknown; errorCode?: unknown } | undefined,
    signedOut = false,
): FoliumSourceError => {
    const cause: KugouNoUrlAnswer = { ...answer, signedOut };
    noUrlAnswers.add(cause);
    return error('not-playable', 'KuGou gave no URL for this song', { cause });
};

const codeOf = (value: unknown): string | undefined => (
    (typeof value === 'number' && Number.isFinite(value)) || (typeof value === 'string' && value) ? String(value) : undefined
);

export const describeKugouFailure = (_operation: 'audio' | 'collection', error: unknown): FoliumSourceFailureDetail | null => {
    // Web 端的請求是裸 fetch：連不上時它拋 TypeError（Failed to fetch）。別的 TypeError 是讀回答時出的錯，不是網路。
    if (error instanceof TypeError) return /fetch/i.test(error.message) ? { case: 'unreachable' } : null;
    const found = sourceErrorOf(error);
    const cause = found ? causeOf(found) : undefined;
    if (found?.code === 'not-playable' && typeof cause === 'object' && cause !== null && noUrlAnswers.has(cause)) {
        const answer = cause as KugouNoUrlAnswer;
        // errcode 0 是酷狗說沒有出錯：這時引的是 status。
        const code = (answer.errorCode === 0 ? undefined : codeOf(answer.errorCode)) ?? codeOf(answer.status);
        return { case: 'no-audio', ...(code ? { code } : {}), ...(answer.signedOut ? { likelyCause: 'sign-in' as const } : {}) };
    }
    if (isKugouApiUnloaded(error)) return { case: 'local-service-stopped' };
    return kugouTransportFailure(error);
};
