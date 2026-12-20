import type { LibraryProviderSwitchCleanupPort } from '../../../src/library/core/account/account.contract';
import { createLibraryAccountSwitchCleanupPort } from '../../../src/library/app/createLibraryAccountPort';
import { recordAccountCall } from './fakeAuthProviders';

// dev/probes/accountBehavior/probeSwitchCleanup.ts
// 賬戶探針的平臺埠：就是應用的那一個（createLibraryAccountSwitchCleanupPort：切換時退出私人 FM、收起集合導航，
// 退出登入時移出那個平臺的歌），外面包一層記賬（switch-cleanup 帶目標平臺，drop-songs 帶退出的平臺）。
// 探針沒有 audio 元素與 automix，App 的控制程式碼給空引用。

const realCleanup = createLibraryAccountSwitchCleanupPort(() => ({
    audioRef: { current: null },
    automixRef: { current: null },
    shouldAutoPlay: { current: false },
    setLyrics: () => {},
    setIsLyricsLoading: () => {},
}));

export const probeSwitchCleanup: LibraryProviderSwitchCleanupPort = {
    leaveProvider: (previousProviderId, nextProviderId) => {
        recordAccountCall({ op: 'switch-cleanup', providerId: nextProviderId });
        return realCleanup.leaveProvider(previousProviderId, nextProviderId);
    },
    holdsSongsOf: providerId => realCleanup.holdsSongsOf(providerId),
    dropSongsOf: providerId => {
        recordAccountCall({ op: 'drop-songs', providerId });
        return realCleanup.dropSongsOf(providerId);
    },
};
