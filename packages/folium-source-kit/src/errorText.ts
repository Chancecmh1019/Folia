// packages/folium-source-kit/src/errorText.ts
// 丟擲的錯要拆成欄位或者一句話的時候（放進一個物件、一條記錄、介面上的一行字），從這裡取：名字、那句話、
// 代號和呼叫棧，都是原文。日誌能直接交 Error 本身的就直接交（console.warn('[模組] ...', error)）：
// 開發者面板的會話日誌和 DevTools 都會記下它的呼叫棧。

/**
 * 丟擲來的東西的那句話。一個錯自己沒有話（AggregateError）：是它裡面第一個錯的話，或者 cause 的話。
 * 拋的不是錯而是一個物件（一個 adapter 把平臺的回答原樣拋了）：是它的 JSON。
 */
export const errorMessage = (thrown: unknown): string => {
    if (thrown instanceof Error) {
        if (thrown.message) return thrown.message;
        const { errors, cause } = thrown as { errors?: unknown; cause?: unknown };
        const inside = Array.isArray(errors) ? errors[0] : cause;
        return inside instanceof Error ? inside.message : '';
    }
    if (typeof thrown !== 'object' || thrown === null) return String(thrown);
    try {
        return JSON.stringify(thrown) ?? Object.prototype.toString.call(thrown);
    } catch {
        return Object.prototype.toString.call(thrown);
    }
};

/** 一個代號或者狀態碼：字串原樣，數轉成字串，別的沒有。 */
export const codeText = (value: unknown): string | undefined => (
    typeof value === 'string' ? value : typeof value === 'number' && Number.isFinite(value) ? String(value) : undefined
);

/**
 * 一個丟擲的錯拆成欄位：名字、那句話、代號和呼叫棧（後兩樣有才帶）。放進一個物件裡打日誌時用它：
 * 物件裡的 Error 本身在會話日誌裡會被 JSON 化成 {}。
 */
export const errorFields = (thrown: unknown): { name: string; message: string; code?: string; stack?: string } => {
    const { name, code, stack } = (thrown instanceof Error ? thrown : {}) as { name?: unknown; code?: unknown; stack?: unknown };
    const held = codeText(code);
    return {
        name: typeof name === 'string' && name ? name : 'Error',
        message: errorMessage(thrown),
        ...(held !== undefined ? { code: held } : {}),
        ...(typeof stack === 'string' && stack ? { stack } : {}),
    };
};
