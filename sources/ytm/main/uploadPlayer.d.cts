export function createUploadPlayer(makeWindow: () => unknown): {
    open(id: string, session: { cookie: string; userAgent: string }): Promise<void>;
    close(): void;
};
