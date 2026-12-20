import { afterEach, describe, expect, it, vi } from 'vitest';
import type { MqttConnect, MqttSocketHandlers } from '@yakult-green-tea/qq-music-api/mqtt';
import { QqQrChannel, cloudflareMqttConnect } from '../../../worker/qqQrChannel';

// test/unit/worker/qqQrChannel.test.ts
// QQ 掃碼登入通道的 Durable Object。
//
// 它是這條通道在 Cloudflare 上唯一持有 MQTT 連線的地方，所以這裡守的是三件會真的出問題的事：
// 訂閱要在二維碼顯示之前就位（clean session + unicast，之前發生的事不會補送）；一個二維碼只能有
// 一條 socket（多一條就是同一次登入多一份 wall-clock 計費）；以及連線一定關得掉。
//
// 用的是真的 codec：注入的是一個會按協議應答的假 broker，不是把監聽器整個 mock 掉。

const varint = (value: number): Uint8Array => {
    const bytes: number[] = [];
    let rest = value;
    do {
        let digit = rest % 128;
        rest = Math.floor(rest / 128);
        if (rest > 0) digit |= 0x80;
        bytes.push(digit);
    } while (rest > 0);
    return Uint8Array.from(bytes);
};

const concat = (...parts: Uint8Array[]): Uint8Array => {
    const total = parts.reduce((sum, part) => sum + part.length, 0);
    const out = new Uint8Array(total);
    let offset = 0;
    for (const part of parts) {
        out.set(part, offset);
        offset += part.length;
    }
    return out;
};

const utf8 = (value: string): Uint8Array => {
    const data = new TextEncoder().encode(value);
    return concat(Uint8Array.from([data.length >> 8, data.length & 0xff]), data);
};

const properties = (entries: Array<[string, string]> = []): Uint8Array => {
    const body = concat(...entries.map(([key, value]) => concat(Uint8Array.from([0x26]), utf8(key), utf8(value))));
    return concat(varint(body.length), body);
};

const frame = (header: number, body: Uint8Array): Uint8Array =>
    concat(Uint8Array.from([header]), varint(body.length), body);

const CONNACK = frame(0x20, concat(Uint8Array.from([0x00, 0x00]), properties()));
const SUBACK = frame(0x90, concat(Uint8Array.from([0x00, 0x01]), properties(), Uint8Array.from([0x00])));
const publish = (type: string, payload: Record<string, unknown>): Uint8Array =>
    frame(
        0x30,
        concat(utf8('management.qrcode_login/x'), properties([['type', type]]), new TextEncoder().encode(JSON.stringify(payload))),
    );

const tick = (): Promise<void> => new Promise(resolve => setTimeout(resolve, 0));

/** 一個按協議應答的假 broker：收到 CONNECT 回 CONNACK，收到 SUBSCRIBE 回 SUBACK。 */
const createBroker = () => {
    const sockets: Array<{ handlers: MqttSocketHandlers; closed: boolean }> = [];
    const connect: MqttConnect = async (_url, _protocol, handlers) => {
        const socket = { handlers, closed: false };
        sockets.push(socket);
        return {
            send: data => {
                const kind = data[0] >> 4;
                if (kind === 1) queueMicrotask(() => handlers.message(CONNACK));
                if (kind === 8) queueMicrotask(() => handlers.message(SUBACK));
            },
            close: () => {
                if (socket.closed) return;
                socket.closed = true;
                handlers.close();
            },
        };
    };
    return { connect, sockets, deliver: (bytes: Uint8Array) => sockets[0].handlers.message(bytes) };
};

const createState = () => ({
    storage: { setAlarm: vi.fn().mockResolvedValue(undefined), deleteAlarm: vi.fn().mockResolvedValue(undefined) },
});

const call = async (channel: QqQrChannel, operation: string, body: unknown = {}) =>
    channel.fetch(
        new Request(`https://qq-qr-channel${operation}`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(body),
        }),
    );

const open = async (channel: QqQrChannel, ttlMs = 60_000) =>
    call(channel, '/open', { qrcodeId: 'qr-fixture', image: 'data:image/png;base64,AAAA', ttlMs });

describe('cloudflareMqttConnect', () => {
    afterEach(() => vi.unstubAllGlobals());

    it('uses the WebSocket constructor and resolves only after the MQTT socket opens', async () => {
        const listeners = new Map<string, Set<(event?: unknown) => void>>();
        const socket = {
            binaryType: 'blob',
            send: vi.fn(),
            close: vi.fn(),
            addEventListener: vi.fn((type: string, listener: (event?: unknown) => void) => {
                const entries = listeners.get(type) ?? new Set();
                entries.add(listener);
                listeners.set(type, entries);
            }),
            removeEventListener: vi.fn((type: string, listener: (event?: unknown) => void) => {
                listeners.get(type)?.delete(listener);
            }),
        };
        const webSocket = vi.fn(function WebSocket() {
            return socket;
        });
        vi.stubGlobal('WebSocket', webSocket);

        let settled = false;
        const connecting = cloudflareMqttConnect('wss://mu.y.qq.com/ws/handshake', 'mqtt', {
            message: vi.fn(),
            close: vi.fn(),
            error: vi.fn(),
        });
        void connecting.then(() => {
            settled = true;
        });

        await Promise.resolve();
        expect(settled).toBe(false);
        expect(webSocket).toHaveBeenCalledWith('wss://mu.y.qq.com/ws/handshake', 'mqtt');

        for (const listener of listeners.get('open') ?? []) listener();
        await connecting;

        expect(socket.binaryType).toBe('arraybuffer');
    });
});

describe('QqQrChannel', () => {
    describe('open', () => {
        it('only resolves once the subscription is live', async () => {
            // 🔴 這條通道全部的正確性都壓在這個順序上：CONNECT 請求的是 clean session、訂閱是
            // unicast，訂閱之前發生的掃碼事件上游不會補送。先把二維碼顯示出去就等於發了一個可能
            // 永遠看不到結果的碼。
            const broker = createBroker();
            const channel = new QqQrChannel(createState(), {}, broker.connect);

            const response = await open(channel);

            expect(response.status).toBe(200);
            expect(broker.sockets).toHaveLength(1);
            // 訂閱完成後監聽器立刻記下 waiting，這就是「已就位」的可觀測證據。
            const body = (await (await call(channel, '/poll', { budgetMs: 0 })).json()) as { events: unknown[] };
            expect(body.events).toEqual([{ type: 'waiting', payload: null }]);
        });

        it('never opens a second socket for the same code', async () => {
            // 一個二維碼兩條連線就是同一次登入被計兩份 wall-clock —— 出向 WebSocket 不支援
            // hibernation，二維碼活著的時候是按牆上時間收費的。
            const broker = createBroker();
            const channel = new QqQrChannel(createState(), {}, broker.connect);

            await open(channel);
            await open(channel);

            expect(broker.sockets).toHaveLength(1);
        });

        it('does not open a second socket when two opens race', async () => {
            const broker = createBroker();
            const channel = new QqQrChannel(createState(), {}, broker.connect);

            await Promise.all([open(channel), open(channel)]);

            expect(broker.sockets).toHaveLength(1);
        });

        it('arms an alarm as the backstop for releasing the connection', async () => {
            const state = createState();
            const channel = new QqQrChannel(state, {}, createBroker().connect);

            await open(channel, 60_000);

            expect(state.storage.setAlarm).toHaveBeenCalledTimes(1);
        });

        it('caps the lifetime at the upstream QR TTL', async () => {
            // 計費面不能靠呼叫方自覺：即使有人送來一個荒唐的 ttl，連線也不該活過二維碼本身。
            const state = createState();
            const channel = new QqQrChannel(state, {}, createBroker().connect);

            await open(channel, 86_400_000);

            expect(state.storage.setAlarm.mock.calls[0][0] - Date.now()).toBeLessThanOrEqual(180_000);
        });

        it('reports a failure instead of leaving a half-open channel', async () => {
            const failing: MqttConnect = async () => {
                throw new Error('upgrade refused');
            };
            const state = createState();
            const channel = new QqQrChannel(state, {}, failing);

            const response = await open(channel);

            expect(response.status).toBe(502);
            expect(state.storage.deleteAlarm).toHaveBeenCalled();
        });
    });

    describe('poll', () => {
        const eventsOf = async (response: Response) =>
            ((await response.json()) as { events: Array<{ type: string }> }).events.map(event => event.type);

        it('answers with the whole event list, not the new ones', async () => {
            // 🔴 呼叫方是無狀態的：它每次都把會話重建成 `waiting`。只回增量會讓它永遠停在 801，
            // 使用者掃了碼介面卻毫無反應。
            const broker = createBroker();
            const channel = new QqQrChannel(createState(), {}, broker.connect);
            await open(channel);

            broker.deliver(publish('scanned', {}));
            await tick();

            expect(await eventsOf(await call(channel, '/poll', { budgetMs: 0 }))).toEqual(['waiting', 'scanned']);
        });

        it('holds the request open until something the caller does not know about happens', async () => {
            const broker = createBroker();
            const channel = new QqQrChannel(createState(), {}, broker.connect);
            await open(channel);

            let settled = false;
            const pending = call(channel, '/poll', { budgetMs: 5_000 }).then(response => {
                settled = true;
                return response;
            });
            await tick();
            // `waiting` 已經在列表裡，但它正是呼叫方重建會話時就假定的狀態，不值得叫醒它。
            expect(settled).toBe(false);

            broker.deliver(publish('scanned', {}));

            expect(await eventsOf(await pending)).toEqual(['waiting', 'scanned']);
        });

        it('gives up at the budget rather than holding the request forever', async () => {
            const broker = createBroker();
            const channel = new QqQrChannel(createState(), {}, broker.connect);
            await open(channel);

            expect(await eventsOf(await call(channel, '/poll', { budgetMs: 20 }))).toEqual(['waiting']);
        });

        it('reports a timeout for a channel that has no connection', async () => {
            // DO 被回收過就沒有 socket 了，這個二維碼已經廢了。重連沒有意義（那是一條新的 MQTT
            // 會話，掃碼事件不會重來），所以如實說超時，讓使用者看到可重試的「已過期」而不是死轉。
            const channel = new QqQrChannel(createState(), {}, createBroker().connect);

            expect(await eventsOf(await call(channel, '/poll', { budgetMs: 0 }))).toEqual(['timeout']);
        });

        it('keeps replaying the terminal event until the channel is released', async () => {
            // 交換失敗重試時還得能再拿到同一份 payload；停止投遞的時機是呼叫方明確 `/close`。
            const broker = createBroker();
            const channel = new QqQrChannel(createState(), {}, broker.connect);
            await open(channel);
            broker.deliver(publish('cookies', { cookies: {} }));
            await tick();

            expect(await eventsOf(await call(channel, '/poll', { budgetMs: 0 }))).toContain('cookies');
            expect(await eventsOf(await call(channel, '/poll', { budgetMs: 0 }))).toContain('cookies');
        });
    });

    describe('image', () => {
        it('hands back the code the channel was opened with', async () => {
            const channel = new QqQrChannel(createState(), {}, createBroker().connect);
            await open(channel);

            const body = (await (await call(channel, '/image')).json()) as { image: string };

            expect(body.image).toBe('data:image/png;base64,AAAA');
        });

        it('answers 404 rather than an empty code when the channel is gone', async () => {
            const channel = new QqQrChannel(createState(), {}, createBroker().connect);

            expect((await call(channel, '/image')).status).toBe(404);
        });
    });

    describe('release', () => {
        it('closes the socket and disarms the alarm on close', async () => {
            const broker = createBroker();
            const state = createState();
            const channel = new QqQrChannel(state, {}, broker.connect);
            await open(channel);

            await call(channel, '/close');

            expect(broker.sockets[0].closed).toBe(true);
            expect(state.storage.deleteAlarm).toHaveBeenCalled();
        });

        it('wakes a poll that was waiting on the closed channel', async () => {
            const broker = createBroker();
            const channel = new QqQrChannel(createState(), {}, broker.connect);
            await open(channel);
            const pending = call(channel, '/poll', { budgetMs: 30_000 });

            await call(channel, '/close');

            expect((await pending).status).toBe(200);
        });

        it('closes the socket when the alarm fires', async () => {
            // 最後一道防線：`/close` 沒送到、監聽器也沒能自己收尾時，計費仍然停得下來。
            const broker = createBroker();
            const channel = new QqQrChannel(createState(), {}, broker.connect);
            await open(channel);

            await channel.alarm();

            expect(broker.sockets[0].closed).toBe(true);
        });

        it('is safe to call twice', async () => {
            const channel = new QqQrChannel(createState(), {}, createBroker().connect);
            await open(channel);

            await call(channel, '/close');

            expect((await call(channel, '/close')).status).toBe(200);
        });
    });

    it('rejects an unknown operation', async () => {
        const channel = new QqQrChannel(createState(), {}, createBroker().connect);

        expect((await call(channel, '/whatever')).status).toBe(404);
    });
});
