// sources/qq/core/qqBackendDeclaration.ts
// 後端在 /login/channels 裡說明的會話存法（`sessionMode`）：續期要靠它分出 Serverless（qqSessionRefresh.ts）。
// 通道列表由 qqProvider.ts 自己記；這裡只記會話存法，探測成功時由它寫進來。

export const QQ_WEB_SIGN_IN_UNCONFIGURED = 'QQ sign-in is not configured on this website';
let declaredSessionMode: string | null = null;
let declaredConfigured: boolean | null = null;

/** 記下 /login/channels 的 `data` 裡的會話存法；沒說就是 null。 */
export const noteQqBackendDeclaration = (data: unknown): void => {
    const declaration = data && typeof data === 'object' ? data as { sessionMode?: unknown; configured?: unknown } : null;
    declaredSessionMode = typeof declaration?.sessionMode === 'string' ? declaration.sessionMode : null;
    declaredConfigured = typeof declaration?.configured === 'boolean' ? declaration.configured : null;
};

export const resetQqBackendDeclaration = (): void => {
    declaredSessionMode = null;
    declaredConfigured = null;
};

/** 後端的會話存法：`sealed`（Serverless，會話就在 token 裡，續期會換 token）或 `stored`；沒說是 null。 */
export const qqBackendSessionMode = (): string | null => declaredSessionMode;

/** A serverless catalog may be reachable without providing account sign-in. */
export const qqWebSignInUnconfigured = (): boolean => declaredSessionMode === 'sealed' && declaredConfigured === false;
