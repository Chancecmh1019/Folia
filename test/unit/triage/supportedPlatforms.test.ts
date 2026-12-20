import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadPrompts } from '../../../.github/scripts/triage/io/context.mjs';
import { config } from './helpers';

// test/unit/triage/supportedPlatforms.test.ts
// issue 分類提示詞裡“已經支援的平臺”來自 .github/triage/config.json 的 supportedPlatforms（triage 的 workflow 只檢出
// .github，讀不到 sources/）。這裡核對那張表和儲存庫裡的音源模組一致：少了一家，針對它的 bug 會被當成“請求接入新平臺”。

const SOURCES_DIR = join(process.cwd(), 'sources');
/**
 * 不是內建音源模組、但同樣算已支援的：Navidrome，和受信表裡 external 的網易雲（不隨包，由外部音源模組接管；
 * 針對它的問題仍是 bug 或 feature，不是“請求接入新平臺”）。
 */
const NOT_SOURCE_MODS = ['Navidrome', '網易雲音樂'];

const builtinSourceNames = () => readdirSync(SOURCES_DIR)
    .map(id => join(SOURCES_DIR, id, 'mod.json'))
    .filter(existsSync)
    .map(file => (JSON.parse(readFileSync(file, 'utf8')) as { name: string }).name);

describe('triage supported platforms', () => {
    it('lists every built-in source mod, and nothing that is gone', () => {
        expect([...config.supportedPlatforms].sort()).toEqual([...builtinSourceNames(), ...NOT_SOURCE_MODS].sort());
    });

    it('asks for no platform that is already supported', () => {
        const supported = config.supportedPlatforms.map((name: string) => name.toLowerCase());
        const clash = config.providerRequest.platformNames.filter((name: string) => supported.some((have: string) => have.includes(name.toLowerCase())));
        expect(clash).toEqual([]);
    });

    it('fills the list into the classify prompt', () => {
        const prompt = loadPrompts(config).classify;
        expect(prompt).not.toContain('{{');
        for (const name of config.supportedPlatforms) expect(prompt).toContain(name);
    });
});
