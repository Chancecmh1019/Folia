import type { FoliumClientApi } from '@folia/folium';
import { connectAppleMusicTransport } from './appleMusicTransport';
import { connectAppleMusicLibraryName } from './appleMusicData';
import { createAppleMusicSource } from './appleMusicProvider';

// sources/appleMusic/client/index.ts
// Apple Music 音源模組的 client 入口：請求經 folium.rpc 交給 main 入口（它帶著伴侶程式）；短名、登入視窗的字、
// Linux 不支援的說明和「全部歌曲」歌單名來自模組自己的語言表。在第一個 await 之前註冊（方案 §5.4 末尾的約定）。

// 應用跑在哪個系統上：渲染程序只看得到 navigator，這裡按 Node 的叫法交給定義（決定可用與否）。
function platformOf(): string {
    const nav = typeof navigator !== 'undefined' ? navigator : null;
    const name = `${(nav as { userAgentData?: { platform?: string } } | null)?.userAgentData?.platform ?? ''} ${nav?.platform ?? ''} ${nav?.userAgent ?? ''}`;
    if (/mac/i.test(name)) return 'darwin';
    if (/win/i.test(name)) return 'win32';
    if (/linux|x11|cros/i.test(name)) return 'linux';
    return 'unknown';
}

/** client 入口。 */
export default function activate(folium: FoliumClientApi): void {
    connectAppleMusicTransport({
        call: <T>(name: string, ...args: unknown[]) => folium.rpc.call<T>(name, ...args),
        error: (code, message, details) => folium.sources.error(code, message, details),
    });
    connectAppleMusicLibraryName(() => folium.i18n.text('libraryPlaylistName'));
    folium.sources.register(createAppleMusicSource({
        text: key => folium.i18n.key(key),
        platform: platformOf(),
    }));
}
