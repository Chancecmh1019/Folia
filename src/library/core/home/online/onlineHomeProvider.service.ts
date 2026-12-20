import type { OmniProviderCapabilities } from '../../../../types/onlineMusic';
import { omni } from '../../../../services/onlineMusic/omni';

// src/library/core/home/online/onlineHomeProvider.service.ts
// 首頁讀當前線上 provider 的能力與名字（經 omni）。原先在 Grid3D 裡：provider 可能被 Folium mod 隨時移除，
// 讀一個剛消失的 provider 不能在渲染時拋錯把首頁帶崩，所以讀不到時按「什麼都不支援」處理。

export const NO_PROVIDER_CAPABILITIES: OmniProviderCapabilities = {
    search: false,
    playback: false,
    lyrics: false,
    auth: false,
    userLibrary: false,
    playlists: false,
    albums: false,
    artists: false,
    recommendations: false,
    mutations: false,
    wordByWordLyrics: false,
};

// The platform only hands out registered provider ids, but a Folium mod can remove its provider at any
// time; reading a provider that just went away must not throw during render and take the home view down.
export const readOnlineProviderCapabilities = (providerId: string): OmniProviderCapabilities => {
    try {
        return omni.getProviderCapabilities(providerId);
    } catch {
        return NO_PROVIDER_CAPABILITIES;
    }
};

export const readOnlineProviderLabel = (providerId: string): string => omni.getProviderLabel(providerId);
