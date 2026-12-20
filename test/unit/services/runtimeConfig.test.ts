import { afterEach, describe, expect, it, vi } from 'vitest';
import { getWebAiProvider } from '../../../src/services/runtimeConfig';

// 當前檔案：驗證 Docker Web 執行時配置優先順序和 provider 歸一化。

describe('getWebAiProvider', () => {
    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it('prefers the Docker runtime provider', () => {
        vi.stubGlobal('window', {
            __FOLIA_RUNTIME_CONFIG__: { aiProvider: 'openai' },
        });

        expect(getWebAiProvider()).toBe('openai');
    });

    it('accepts the Docker gemini provider', () => {
        vi.stubGlobal('window', {
            __FOLIA_RUNTIME_CONFIG__: { aiProvider: 'gemini' },
        });

        expect(getWebAiProvider()).toBe('gemini');
    });

    it('defaults to gemini without runtime configuration', () => {
        vi.stubGlobal('window', {});

        expect(getWebAiProvider()).toBe('gemini');
    });
});
