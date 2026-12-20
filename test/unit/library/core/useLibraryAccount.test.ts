// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';

// test/unit/library/core/useLibraryAccount.test.ts
// 賬戶繫結（A3）：訂閱 controller 快照，登入會話原樣交出（登入視窗自己定畫什麼），切換確認與失敗後的自檢翻譯好；
// 細粒度 selector 只在自己那一塊變化時重渲染。
// controller 用一個只有 getSnapshot / subscribe 的假實現驅動（動作由 controller 自己的單測覆蓋）。

// 翻譯函式身份穩定（真實 i18n 在語言不變時也是），帶插值時把引數拼進結果，便於斷言。
const translate = vi.hoisted(() => (key: string, values?: Record<string, unknown>) => (
    values ? `${key}${JSON.stringify(values)}` : key
));
vi.mock('react-i18next', () => ({
    useTranslation: () => ({ t: translate }),
}));

import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import {
    translateLoginSelfCheck,
    useLibraryAccount,
    useLibraryAccountLogin,
    useLibraryAccountPendingSwitch,
    useLibraryAccountProviders,
    type LibraryAccountView,
} from '@/library/core/account/useLibraryAccount';
import type {
    LibraryAccountController,
    LibraryAccountSnapshot,
    LibraryLoginSessionSnapshot,
} from '@/library/core/account/account.contract';
import type { ProviderAccountSummary } from '@/types/onlineMusic';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const provider = (providerId: string, shortName: string): ProviderAccountSummary => ({
    providerId,
    displayName: `${shortName} display`,
    shortName,
    availability: { configured: true },
    status: 'authenticated',
    user: null,
    collections: [],
});

const PROVIDERS = [provider('netease', 'NetEase'), provider('quill', 'Quill')];

const quillLogin: LibraryLoginSessionSnapshot = {
    id: 3,
    providerId: 'quill',
    phase: 'expired',
    methods: [
        { id: 'qq', labelKey: 'home.qqLoginMethodQq', iconKey: 'qq' },
        { id: 'wechat', labelKey: 'home.qqLoginMethodWechat', iconKey: 'wechat' },
    ],
    selectedMethodId: 'wechat',
    inBrowser: false,
    codeImage: 'qr.png',
    canReopenLoginPage: true,
    failure: null,
    selfCheck: null,
    checksAfterLogin: false,
    localService: { available: false, failed: false, error: null, restarting: false },
    texts: null,
};

const createFakeController = (initial: LibraryAccountSnapshot) => {
    let snapshot = initial;
    const listeners = new Set<() => void>();
    const controller = {
        getSnapshot: () => snapshot,
        subscribe: (listener: () => void) => {
            listeners.add(listener);
            return () => { listeners.delete(listener); };
        },
    } as unknown as LibraryAccountController;
    return {
        controller,
        set: (patch: Partial<LibraryAccountSnapshot>) => {
            snapshot = { ...snapshot, ...patch };
            act(() => { for (const listener of [...listeners]) listener(); });
        },
        listenerCount: () => listeners.size,
    };
};

const baseSnapshot = (): LibraryAccountSnapshot => ({
    providers: PROVIDERS,
    activeProviderId: 'netease',
    login: null,
    setup: null,
    pendingSwitch: null,
    logout: { providerId: null, status: 'idle' },
    sync: { providerId: null, status: 'idle' },
    lastLoginCompletion: null,
});

let root: Root | null = null;

const mount = (element: React.ReactElement) => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
    act(() => root!.render(element));
};

afterEach(() => {
    act(() => root?.unmount());
    root = null;
});

describe('useLibraryAccount', () => {
    it('hands over the sign-in as it is, translates the pending switch, and follows controller updates', () => {
        const fake = createFakeController(baseSnapshot());
        let view: LibraryAccountView | null = null;
        let login: LibraryLoginSessionSnapshot | null = null;
        const Probe = () => {
            view = useLibraryAccount(fake.controller);
            login = useLibraryAccountLogin(fake.controller);
            return null;
        };
        mount(React.createElement(Probe));

        expect(login).toBeNull();
        expect(view!.pendingSwitch).toBeNull();

        fake.set({ login: quillLogin, pendingSwitch: { id: 7, from: 'netease', to: 'quill', reason: 'activate-after-login' } });

        expect(view!.snapshot.login).toBe(quillLogin);
        expect(login).toBe(quillLogin);
        // 確認框裡的平臺名與 omni.getProviderLabel 同一取法（shortName 優先）。
        expect(view!.pendingSwitch).toEqual({
            request: { id: 7, from: 'netease', to: 'quill', reason: 'activate-after-login' },
            title: 'home.switchOnlineProvider',
            description: 'home.confirmOnlineProviderSwitch{"provider":"Quill"}',
        });
    });

    it('translates the self-check: still running, failed, or its verdict with the layers it checked', () => {
        expect(translateLoginSelfCheck(translate as never, null, 'Quill')).toBeNull();
        expect(translateLoginSelfCheck(translate as never, { status: 'running' }, 'Quill')).toMatchObject({ running: true, verdict: null, items: [] });
        expect(translateLoginSelfCheck(translate as never, { status: 'failed', message: 'IPC closed' }, 'Quill')).toMatchObject({ running: false, verdict: null });
        const done = translateLoginSelfCheck(translate as never, {
            status: 'done',
            result: { providerId: 'quill', runtime: 'electron', startedAt: 0, durationMs: 9, backend: null, proxy: null, hosts: [] },
            verdict: { kind: 'network-ok', detail: null, proxy: null },
        }, 'Quill');
        expect(done).toMatchObject({ running: false, error: null });
        expect(done!.verdict).toEqual(expect.any(String));
    });

    it('re-renders a fine-grained subscriber only when its own slice changes', () => {
        const fake = createFakeController({ ...baseSnapshot(), login: quillLogin });
        const renders = { login: 0, switch: 0, providers: 0 };
        const LoginProbe = () => { useLibraryAccountLogin(fake.controller); renders.login += 1; return null; };
        const SwitchProbe = () => { useLibraryAccountPendingSwitch(fake.controller); renders.switch += 1; return null; };
        const ProvidersProbe = () => { useLibraryAccountProviders(fake.controller); renders.providers += 1; return null; };
        mount(React.createElement(React.Fragment, null,
            React.createElement(LoginProbe),
            React.createElement(SwitchProbe),
            React.createElement(ProvidersProbe)));
        const initial = { ...renders };

        // 只換了登出狀態：三塊都沒變，誰都不重渲染。
        fake.set({ logout: { providerId: 'netease', status: 'pending' } });
        expect(renders).toEqual(initial);

        // 只換了 provider 列表：登入不動；切換確認與賬戶列表讀它，會重渲染。
        fake.set({ providers: [...PROVIDERS] });
        expect(renders.login).toBe(initial.login);
        expect(renders.providers).toBe(initial.providers + 1);

        fake.set({ login: null });
        expect(renders.login).toBe(initial.login + 1);
        expect(renders.providers).toBe(initial.providers + 1);
    });

    it('unsubscribes on unmount', () => {
        const fake = createFakeController(baseSnapshot());
        const Probe = () => { useLibraryAccount(fake.controller); return null; };
        mount(React.createElement(Probe));
        expect(fake.listenerCount()).toBeGreaterThan(0);

        act(() => root?.unmount());
        root = null;

        expect(fake.listenerCount()).toBe(0);
    });
});
