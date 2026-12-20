import { createMqttListenOver, type MqttConnect, type QrEvent, type QrEventListener } from '@yakult-green-tea/qq-music-api/mqtt';

// worker/qqQrChannel.ts

/**
 * QQ 掃碼登入通道在 Cloudflare 上的宿主：一個 Durable Object，持有一條出向 MQTT WebSocket。
 *
 * 為什麼非要 DO 不可：這條通道的 CONNECT 請求的是 clean session、訂閱是 unicast，斷連期間上游
 * 既不保留也不補送。Worker 的一次呼叫結束連線就沒了，下一次 `/login/qr/check` 重新連上時
 * `scanned`、`cookies` 已經錯過——`cookies` 裡裝的是換憑證用的令牌，漏掉就是死局。所以必須有個
 * 能跨呼叫活著的東西握住這條連線，Cloudflare 上只有 DO 能做到。
 *
 * 🔴 它只搬運登入階段的暫態：`qrcodeID`、二維碼圖、以及到目前為止收到的 MQTT 事件。憑證交換留在
 * 請求側（後端的 `exchangeQqLogin` 用的是請求作用域的 HTTP client 與 device），所以這裡從頭到尾
 * 看不到 credential、musickey 或 sealed token，也就沒有什麼值得長存的東西。
 *
 * 🔴 成本：出向 WebSocket 不支援 hibernation，二維碼活著的時候按 wall-clock 計費。所以「一個二維碼
 * 只開一條 socket」和「一定關得掉」是硬要求，不是最佳化——三重保險見 `open` 的冪等、`close` 的顯式
 * 釋放，以及 `alarm` 的兜底。
 *
 * 平臺型別在這裡自己宣告：儲存庫沒有裝 `@cloudflare/workers-types`，而 DO 與出向 WebSocket 都不在
 * DOM lib 裡。宣告面刻意收到只用得到的那幾個成員。
 */

interface DurableObjectStateLike {
    storage: {
        setAlarm(scheduledTime: number): Promise<void>;
        deleteAlarm(): Promise<void>;
    };
}

/** 二維碼最長活 3 分鐘（後端 `QR_TTL_MS`）；再長的 ttl 一律截斷，計費面不能靠呼叫方自覺。 */
const MAX_TTL_MS = 180_000;

/**
 * Cloudflare 的 `MqttConnect`。
 *
 * Cloudflare 支援標準的出向 WebSocket constructor。這裡必須等 `open` 才 resolve：協議層會在
 * `MqttConnect` resolve 後立刻傳送 CONNECT，提早 resolve 會把第一幀丟在握手期間。
 */
export const cloudflareMqttConnect: MqttConnect = (url, protocol, handlers) =>
    new Promise((resolve, reject) => {
        const socket = new WebSocket(url, protocol);
        socket.binaryType = 'arraybuffer';
        let opened = false;
        const timer = setTimeout(() => {
            socket.close();
            reject(new Error('MQTT handshake timeout'));
        }, 20_000);
        const onOpen = (): void => {
            opened = true;
            clearTimeout(timer);
            socket.removeEventListener('open', onOpen);
            resolve({
                // 🔴 只發這個檢視覆蓋的位元組，不是它背後的 ArrayBuffer。協議側的包是 Node `Buffer` 語義的
                // 分配，可能是一塊共享池的切片；直接把 `data.buffer` 交出去會把池裡無關的記憶體一起發上線。
                send: data => {
                    const frame = new Uint8Array(data.byteLength);
                    frame.set(data);
                    socket.send(frame.buffer);
                },
                close: () => socket.close(),
            });
        };
        socket.addEventListener('open', onOpen);
        socket.addEventListener('message', event => handlers.message(event.data));
        socket.addEventListener('close', () => {
            clearTimeout(timer);
            if (opened) handlers.close();
            else reject(new Error('MQTT WebSocket closed before opening'));
        });
        socket.addEventListener('error', () => {
            clearTimeout(timer);
            const error = new Error('MQTT WebSocket error');
            if (opened) handlers.error(error);
            else reject(error);
        });
    });

/** 只有這些事件代表「呼叫方還不知道的狀態變化」；`waiting` 是它重建會話時就假定了的。 */
const isStateChange = (event: QrEvent): boolean => event.type !== 'waiting';

const json = (body: unknown, status = 200): Response =>
    new Response(JSON.stringify(body), {
        status,
        headers: { 'content-type': 'application/json; charset=utf-8' },
    });

export class QqQrChannel {
    private readonly state: DurableObjectStateLike;
    private readonly connect: MqttConnect;
    private listener: QrEventListener | null = null;
    private opening: Promise<void> | null = null;
    private events: QrEvent[] = [];
    private image = '';
    private waiters: Array<() => void> = [];

    // 第三個引數只有測試會傳；Cloudflare 具現化 DO 時只給前兩個。
    public constructor(state: DurableObjectStateLike, _env: unknown, connect: MqttConnect = cloudflareMqttConnect) {
        this.state = state;
        this.connect = connect;
    }

    public async fetch(request: Request): Promise<Response> {
        const url = new URL(request.url);
        try {
            if (url.pathname === '/open') {
                const body = (await request.json()) as { qrcodeId?: string; image?: string; ttlMs?: number };
                await this.open(String(body.qrcodeId ?? ''), String(body.image ?? ''), Number(body.ttlMs ?? 0));
                return json({ ok: true });
            }
            if (url.pathname === '/image') {
                // 被回收過的 DO 沒有圖。如實回 404 讓 `/login/qr/create` 變成 502，比回一個空圖好：
                // 空圖在介面上是一個永遠掃不出來的方塊。
                if (!this.image) return json({ error: 'no qr image' }, 404);
                return json({ image: this.image });
            }
            if (url.pathname === '/poll') {
                const body = (await request.json()) as { budgetMs?: number };
                return json({ events: await this.poll(Number(body.budgetMs ?? 0)) });
            }
            if (url.pathname === '/close') {
                await this.release();
                return json({ ok: true });
            }
            return json({ error: 'unknown channel operation' }, 404);
        } catch {
            // 不把底層異常物件寫進平臺日誌，避免未來的 transport 錯誤夾帶 URL 或會話細節。
            console.error('[qq-qr-channel] operation failed');
            return json({ error: 'channel operation failed' }, 502);
        }
    }

    /** 兜底：即使 `/close` 沒送到、監聽器也沒能自己收尾，二維碼到期時連線一定被釋放。 */
    public async alarm(): Promise<void> {
        await this.release();
    }

    /**
     * 連上並訂閱，**訂閱成功（SUBACK）才返回**。
     *
     * 必須等：二維碼顯示出去之前訂閱就得存在，否則「顯示後、訂閱前」這一小段時間裡被掃，事件不會補送。
     * 同一個二維碼重複呼叫是冪等的——多開一條 socket 就是同一次登入被計兩份 wall-clock。
     */
    private async open(qrcodeId: string, image: string, ttlMs: number): Promise<void> {
        if (!qrcodeId) throw new Error('open requires a qrcodeId');
        if (this.opening) return this.opening;
        if (this.listener) return;
        const ttl = Math.min(Math.max(ttlMs, 0), MAX_TTL_MS);
        this.image = image;
        this.opening = (async () => {
            const listener = createMqttListenOver(this.connect)(qrcodeId, event => this.record(event), ttl);
            this.listener = listener;
            // 監聽器自己會在 `ttl` 到期時收尾，alarm 只是它沒能收尾時的第二道防線。
            void listener.done.catch(() => this.record({ type: 'loginFailed', payload: null }));
            await this.state.storage.setAlarm(Date.now() + ttl);
            await listener.ready;
        })();
        try {
            await this.opening;
        } catch (error) {
            await this.release();
            throw error;
        } finally {
            this.opening = null;
        }
    }

    /**
     * 一次限時觀察。
     *
     * 回的是**到目前為止的完整事件列**而不是增量：呼叫方是無狀態的，每次都把會話重建成 `waiting`，
     * 只回新事件會讓它永遠停在 801。等待條件相應地是「出現了 `waiting` 以外的事件」——那才是它還
     * 不知道的東西，否則沒人掃的時候每 2 秒一次的輪詢會立刻返回，白白浪費這個預算。
     */
    private async poll(budgetMs: number): Promise<QrEvent[]> {
        // 被回收過的 DO 沒有 socket 也沒有事件，這個二維碼已經廢了。如實說「超時」，讓使用者看到一個
        // 可重試的「已過期」，而不是一個永遠轉下去的圈。重連沒有意義：那是一條新的 MQTT 會話。
        if (!this.listener) return [{ type: 'timeout', payload: null }];
        if (this.events.some(isStateChange)) return [...this.events];
        await this.waitForChange(Math.min(Math.max(budgetMs, 0), MAX_TTL_MS));
        return [...this.events];
    }

    private waitForChange(budgetMs: number): Promise<void> {
        return new Promise<void>(resolve => {
            let settled = false;
            const done = (): void => {
                if (settled) return;
                settled = true;
                clearTimeout(timer);
                this.waiters = this.waiters.filter(waiter => waiter !== done);
                resolve();
            };
            const timer = setTimeout(done, budgetMs);
            this.waiters.push(done);
        });
    }

    private record(event: QrEvent): void {
        this.events.push(event);
        if (!isStateChange(event)) return;
        for (const waiter of [...this.waiters]) waiter();
    }

    /** 關 socket、清暫態、撤銷 alarm。可以重複呼叫。 */
    private async release(): Promise<void> {
        this.listener?.close();
        this.listener = null;
        this.image = '';
        for (const waiter of [...this.waiters]) waiter();
        await this.state.storage.deleteAlarm().catch(() => undefined);
    }
}
