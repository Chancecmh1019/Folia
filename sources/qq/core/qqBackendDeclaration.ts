// sources/qq/core/qqBackendDeclaration.ts
// 后端在 /login/channels 里说明的会话存法（`sessionMode`）：续期要靠它分出 Serverless（qqSessionRefresh.ts）。
// 通道列表由 qqProvider.ts 自己记；这里只记会话存法，探测成功时由它写进来。

export const QQ_WEB_SIGN_IN_UNCONFIGURED = 'QQ sign-in is not configured on this website';
let declaredSessionMode: string | null = null;
let declaredConfigured: boolean | null = null;

/** 记下 /login/channels 的 `data` 里的会话存法；没说就是 null。 */
export const noteQqBackendDeclaration = (data: unknown): void => {
    const declaration = data && typeof data === 'object' ? data as { sessionMode?: unknown; configured?: unknown } : null;
    declaredSessionMode = typeof declaration?.sessionMode === 'string' ? declaration.sessionMode : null;
    declaredConfigured = typeof declaration?.configured === 'boolean' ? declaration.configured : null;
};

export const resetQqBackendDeclaration = (): void => {
    declaredSessionMode = null;
    declaredConfigured = null;
};

/** 后端的会话存法：`sealed`（Serverless，会话就在 token 里，续期会换 token）或 `stored`；没说是 null。 */
export const qqBackendSessionMode = (): string | null => declaredSessionMode;

/** A serverless catalog may be reachable without providing account sign-in. */
export const qqWebSignInUnconfigured = (): boolean => declaredSessionMode === 'sealed' && declaredConfigured === false;
