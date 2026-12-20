import type { FoliumSourceMainApi } from '@folia/folium';
import { createCompanionClient } from './companionClient.cjs';

// sources/appleMusic/main/index.ts
// Apple Music 音源模組的 main 入口：遷之前 main.cjs 裡的那一塊（createCompanionClient、apple-music-request 通道、
// 沒人接手時暫停、will-quit 時關掉）接到 api.* 上：
//   - 伴侶程式：執行檔經 api.native.path('apple-music-companion')（宿主按名字找：打包後在 resources/apple-music，
//     開發時在 build/apple-music-native；Linux 沒有，請求照舊答 runtime-unavailable）；它的資料夾是受信表認領的
//     userData 目錄 apple-music-companion（api.paths.legacy），登入、storefront 和網頁資料都在裡面，升級來的登入還在；
//   - 請求：視窗經 folium.rpc 的 `request` 發操作（宿主只放主視窗主框架的呼叫進來，和以前 companionIpc.cjs 的
//     來源校驗一樣），操作白名單仍由 companionRequests.cjs 核對；
//   - 主視窗重建後沒有視窗接手播放（api.onPlayersOrphaned）：伴侶程式在執行就暫停它，以前是 main.cjs 的
//     pauseExternalPlayersNobodyFollows 直接調；
//   - 停用或清除資料（api.onBeforeUnload）時關掉伴侶程式（斷開父程序通道，它自己退出），並等它真退出（最多 2.5 秒），
//     資料夾裡的檔案才放開；退出時同樣關掉（api.onBeforeQuit，
//     只在伴侶程式執行時登記：登記著就讓宿主每次退出都多等一輪），以前是 main.cjs 的 will-quit。
// Windows 上隱藏宿主只在啟播時保持可見、大陸 storefront 在頁面裡改 storefrontId / playbackMode，都在原樣搬來的
// nativeSpawn.cjs、companionRequests.cjs、companionStorefront.cjs 里。

const NATIVE_NAME = 'apple-music-companion';
// The companion's profile folder under userData, which the trusted table's row claims (same word as the native file).
const PROFILE_DIR = 'apple-music-companion';

/** main 入口。 */
export default function activate(api: FoliumSourceMainApi): void {
    // A platform the app ships no companion for, or an app whose companion file is missing (a development run that has
    // not built it), answers every request with runtime-unavailable at once.
    let nativeExecutablePath = '';
    try {
        nativeExecutablePath = api.native.path(NATIVE_NAME);
    } catch (error) {
        console.info('[AppleMusic] No companion here', error instanceof Error ? error.message : String(error));
    }

    let quitHold: (() => void) | null = null;
    const client = createCompanionClient({
        nativeExecutablePath,
        profilePath: api.paths.legacy(PROFILE_DIR),
        // The quit is held only while a companion runs: a handler that is there at all holds every quit for a round.
        onRunningChanged: running => {
            if (running) {
                quitHold ??= api.onBeforeQuit(() => { void client.close(); });
            } else if (quitHold) {
                const release = quitHold;
                quitHold = null;
                release();
            }
        },
    });

    api.rpc.handle('request', (operation: unknown, params: unknown) => (
        client.request(String(operation), params && typeof params === 'object' ? params as Record<string, unknown> : {})
    ));
    // The window that followed the player went and no window took the playback over: nobody can stop it any more.
    api.onPlayersOrphaned(() => {
        client.pauseIfRunning().catch((error: unknown) => {
            console.warn('[AppleMusic] The companion player could not be paused', error);
        });
    });
    // Turned off or its data cleared: waits for the companion to exit, so the profile folder is free to remove.
    api.onBeforeUnload(() => client.close());
}
