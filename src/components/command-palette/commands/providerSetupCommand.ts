import { ListChecks } from 'lucide-react';
import { omni } from '../../../services/onlineMusic/omni';
import { useOnlineProviderAccountStore } from '../../../stores/useOnlineProviderAccountStore';
import { openLoginWindow } from '../../login/loginWindowStore';
import { defineCommand } from '../commandFactories';
import type { CommandPaletteCommand } from '../types';

// src/components/command-palette/commands/providerSetupCommand.ts
// 當前平臺的配置清單（平臺聲明瞭 auth.getSetup，例如要裝本機程式才能播放的平臺）：開啟登入視窗，直接到清單。
// 沒登入的平臺照常登入，登入之後的檢查會給出清單。只在當前平臺有清單時出現。

export const providerSetupCommand: CommandPaletteCommand = defineCommand({
    id: 'provider-playback-setup',
    group: 'settings',
    title: 'Platform playback setup',
    description: 'Open the setup checklist of the current platform',
    keywords: ['playback setup', 'platform setup', '播放設定', '平台配置'],
    icon: ListChecks,
    isAvailable: () => omni.hasSetup(useOnlineProviderAccountStore.getState().activeProviderId),
    execute: () => {
        openLoginWindow(useOnlineProviderAccountStore.getState().activeProviderId, null, 'setup');
        return true;
    },
});
