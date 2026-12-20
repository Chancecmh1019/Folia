import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { keptPlayAccountsOf, navidromePlayAccount, recentPlayRecordsOf, watchRecentPlays, type PlayScope, type RecentPlay } from '../home/explore/recentPlays';
import { omni } from '../../../services/onlineMusic/omni';
import { getNavidromeConfig } from '../../../services/navidromeService';
import { useOnlineProviderAccountStore } from '../../../stores/useOnlineProviderAccountStore';
import { getPlaybackSongKey } from '../../../utils/appPlaybackGuards';
import { mergeRecentPlays } from './historyDays';

// src/components/app/scratchpad/useScratchpadHistory.ts
// 速記簿「播放歷史」頁的資料：每個線上平臺按它此刻登入的賬戶（沒有賬戶的平臺是空賬戶）、本地檔案、此刻連著的
// Navidrome（伺服器上的那個使用者）各讀最近七天的播放記錄，合成一條。和錄的時候是同一個賬戶鍵（useRecentPlaysRecorder）。
// 放了一首、換了賬戶、平臺增減或切換狀態時重讀（換了 Navidrome 伺服器沒有通知，下一首播放時跟上）。
// 只用於匹配和停用了的音源（Folium 2.0 方案 §5.3）也讀：不讀它的賬號，按本機存過的它的每個賬戶各讀一份，歌留在歷史裡、
// 標「音源未啟用」。
// 平臺列表經 omni 讀（介面層不碰 provider 登入檔，Dedicatus D110 守著）。

const subscribeProviders = (listener: () => void) => omni.subscribeProviders(listener);
const providerRegistryVersion = () => omni.getProviderRegistryVersion();

/** 此刻播放歷史讀的那幾份記錄：每個線上平臺此刻的賬戶、本地檔案、此刻連著的 Navidrome 使用者。刪除記錄也只刪這幾份裡的。 */
export const historyScopes = (): PlayScope[] => {
    const navidromeAccount = navidromePlayAccount(getNavidromeConfig());
    return [
        ...omni.getProviderSummaries().map((summary): PlayScope => (
            { kind: 'online', providerId: summary.providerId, accountId: String(summary.user?.id ?? '') }
        )),
        ...omni.getSourcesNotShown().flatMap(providerId => keptPlayAccountsOf(providerId).map((accountId): PlayScope => (
            { kind: 'online', providerId, accountId }
        ))),
        { kind: 'local' },
        ...(navidromeAccount ? [{ kind: 'navidrome', accountId: navidromeAccount } as const] : []),
    ];
};

export const useScratchpadHistory = (): RecentPlay[] => {
    // 記錄變了只是通知（watchRecentPlays），讀取在下面的 useMemo 裡：用一個計數讓它重算。
    const [version, setVersion] = useState(0);
    useEffect(() => watchRecentPlays(() => setVersion(current => current + 1)), []);
    const registryVersion = useSyncExternalStore(subscribeProviders, providerRegistryVersion);
    // 平臺摘要裡的 user 來自賬戶 store：換了賬戶也重讀。
    const accounts = useOnlineProviderAccountStore(state => state.accounts);
    return useMemo(() => {
        // version、registryVersion、accounts 不在式子裡，只在依賴裡：它們一變就重讀。
        const lists = historyScopes().map(recentPlayRecordsOf);
        return mergeRecentPlays(lists, play => getPlaybackSongKey(play.song));
    }, [accounts, registryVersion, version]);
};
