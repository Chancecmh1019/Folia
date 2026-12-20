import { beforeEach, describe, expect, it, vi } from 'vitest';

// test/unit/onlineMusic/qqServerlessAdapter.test.ts
// 兩個平臺的部署 adapter 只負責一件事：把 `/api/qq/...` 還原成後端 `./serverless` 認識的路徑。
// 這裡斷言的是「還原結果」，不是後端行為 —— 後端契約由 qq-music-api 自己的測試守。

const handleRequestMock = vi.hoisted(() => vi.fn());

vi.mock('@yakult-green-tea/qq-music-api/serverless', () => ({
    default: handleRequestMock,
}));

import { handleQq } from '../../../worker/qq';

// 取出 adapter 實際轉發給後端的那個 Request 的 URL。
const forwardedUrl = (): URL => new URL(handleRequestMock.mock.calls[0][0].url);
const forwardedEnv = () => handleRequestMock.mock.calls[0][1];
const forwardedRelay = () => handleRequestMock.mock.calls[0][2]?.qqRelay;

/** 一個假的 DO namespace：記下每次拿到的物件名和轉發給 stub 的請求。 */
const createNamespace = (respond: (operation: string) => Response = () => new Response('{}')) => {
    const names: string[] = [];
    const operations: string[] = [];
    return {
        names,
        operations,
        namespace: {
            idFromName: (name: string) => {
                names.push(name);
                return { toString: () => name };
            },
            get: () => ({
                fetch: async (request: Request) => {
                    const operation = new URL(request.url).pathname;
                    operations.push(operation);
                    return respond(operation);
                },
            }),
        },
    };
};

describe('QQ serverless deployment adapters', () => {
    beforeEach(() => {
        handleRequestMock.mockReset();
        handleRequestMock.mockResolvedValue(new Response('{}', { status: 200 }));
    });

    describe('Cloudflare worker entry', () => {
        it('strips the /api/qq prefix and keeps the query untouched', async () => {
            await handleQq(
                new Request('https://folia.example/api/qq/login/qr/check?key=abc&timestamp=1'),
                { QQ_SESSION_SECRET: 'secret' },
            );

            const url = forwardedUrl();
            expect(url.pathname).toBe('/login/qr/check');
            expect(url.searchParams.get('key')).toBe('abc');
            expect(url.searchParams.get('timestamp')).toBe('1');
        });

        it('forwards path parameters that the backend reads off the pathname', async () => {
            await handleQq(
                new Request('https://folia.example/api/qq/getMusicPlay/003abc'),
                { QQ_SESSION_SECRET: 'secret' },
            );

            expect(forwardedUrl().pathname).toBe('/getMusicPlay/003abc');
        });

        it('carries the session header through instead of rebuilding the request', async () => {
            await handleQq(
                new Request('https://folia.example/api/qq/login/status', {
                    headers: { 'X-QQ-Session': 'qq1.a.k.i.c' },
                }),
                { QQ_SESSION_SECRET: 'secret' },
            );

            expect(handleRequestMock.mock.calls[0][0].headers.get('x-qq-session')).toBe('qq1.a.k.i.c');
        });

        it('passes only the two secrets the backend declares', async () => {
            await handleQq(
                new Request('https://folia.example/api/qq/login/channels'),
                { QQ_SESSION_SECRET: 'current', QQ_SESSION_SECRET_PREVIOUS: 'previous' },
            );

            expect(forwardedEnv()).toEqual({
                QQ_SESSION_SECRET: 'current',
                QQ_SESSION_SECRET_PREVIOUS: 'previous',
            });
        });

        it('reduces a bare prefix to the backend root rather than an empty path', async () => {
            await handleQq(new Request('https://folia.example/api/qq'), {});

            expect(forwardedUrl().pathname).toBe('/');
        });
    });

    describe('QQ scan channel relay', () => {
        it('offers no relay when the Durable Object is not bound', async () => {
            // 🔴 沒繫結不是錯誤，是能力宣告：後端據此只宣告微信。binding 故意不在入庫的
            // wrangler.jsonc 裡，所以這才是絕大多數部署的形態。
            await handleQq(new Request('https://folia.example/api/qq/login/channels'), {
                QQ_SESSION_SECRET: 'secret',
            });

            expect(forwardedRelay()).toBeUndefined();
        });

        it('offers no relay without a secret, so nobody scans a code that cannot be exchanged', async () => {
            // 沒有 secret 時登入路由本來就回 501；此時宣告一條點進去必定失敗的通道只會白掃一次。
            await handleQq(new Request('https://folia.example/api/qq/login/channels'), {
                QQ_QR_CHANNEL: createNamespace().namespace,
            });

            expect(forwardedRelay()).toBeUndefined();
        });

        it('offers a relay once both the binding and the secret exist', async () => {
            await handleQq(new Request('https://folia.example/api/qq/login/channels'), {
                QQ_SESSION_SECRET: 'secret',
                QQ_QR_CHANNEL: createNamespace().namespace,
            });

            expect(forwardedRelay()).toBeDefined();
        });

        it('addresses one code to one object, so open and poll reach the same connection', async () => {
            const fake = createNamespace();
            await handleQq(new Request('https://folia.example/api/qq/login/qr/check'), {
                QQ_SESSION_SECRET: 'secret',
                QQ_QR_CHANNEL: fake.namespace,
            });
            const relay = forwardedRelay();

            await relay.open('qr-fixture', 'data:image/png;base64,AAAA', 60_000);
            await relay.poll('qr-fixture', 0);

            expect(fake.names[0]).toBe(fake.names[1]);
            expect(fake.operations).toEqual(['/open', '/poll']);
        });

        it('does not use the qrcodeID as the object name', async () => {
            // qrcodeID 就印在二維碼圖裡，掃過的人都知道。對外確實要有合法 unikey 才進得來，但把
            // 物件名做成不可猜是零成本的縱深。
            const fake = createNamespace();
            await handleQq(new Request('https://folia.example/api/qq/login/qr/check'), {
                QQ_SESSION_SECRET: 'secret',
                QQ_QR_CHANNEL: fake.namespace,
            });

            await forwardedRelay().close('qr-fixture');

            expect(fake.names[0]).not.toContain('qr-fixture');
        });

        it('gives two deployments different object names for the same code', async () => {
            const first = createNamespace();
            await handleQq(new Request('https://folia.example/api/qq/login/qr/check'), {
                QQ_SESSION_SECRET: 'secret-one',
                QQ_QR_CHANNEL: first.namespace,
            });
            await forwardedRelay().close('qr-fixture');

            handleRequestMock.mockClear();
            const second = createNamespace();
            await handleQq(new Request('https://folia.example/api/qq/login/qr/check'), {
                QQ_SESSION_SECRET: 'secret-two',
                QQ_QR_CHANNEL: second.namespace,
            });
            await forwardedRelay().close('qr-fixture');

            expect(first.names[0]).not.toBe(second.names[0]);
        });

        it('surfaces a failed channel call instead of reporting an empty observation', async () => {
            // 靜默回空會讓 checkLogin 一路回 801：二維碼明明已經廢了，介面卻一直轉。
            const fake = createNamespace(() => new Response('{}', { status: 500 }));
            await handleQq(new Request('https://folia.example/api/qq/login/qr/check'), {
                QQ_SESSION_SECRET: 'secret',
                QQ_QR_CHANNEL: fake.namespace,
            });

            await expect(forwardedRelay().poll('qr-fixture', 0)).rejects.toThrow('poll');
        });

        it('reads the event list back off the channel response', async () => {
            const events = [{ type: 'waiting', payload: null }, { type: 'scanned', payload: null }];
            const fake = createNamespace(() => new Response(JSON.stringify({ events })));
            await handleQq(new Request('https://folia.example/api/qq/login/qr/check'), {
                QQ_SESSION_SECRET: 'secret',
                QQ_QR_CHANNEL: fake.namespace,
            });

            expect(await forwardedRelay().poll('qr-fixture', 20_000)).toEqual(events);
        });
    });
});
