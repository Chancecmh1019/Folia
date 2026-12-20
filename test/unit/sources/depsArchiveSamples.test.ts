import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
// test/unit/sources/depsArchiveSamples.test.ts
// 依賴歸檔樣例（test/fixtures/folium-sources/deps-archive/）釘的上游版本要和根 package.json 的一致：建置按樣例釘的版本核對
// 裝著的包，升級上游時只改了根 package.json 的話，樣例建置會報版本不符，而它的 CI 冒煙不一定在那個 PR 上跑。這裡先報出來。

const ROOT = path.resolve(__dirname, '../../..');
const SAMPLES = path.join(ROOT, 'test/fixtures/folium-sources/deps-archive');
const readJson = (file: string) => JSON.parse(fs.readFileSync(file, 'utf8')) as {
    dependencies?: Record<string, string>;
    folia?: { dependencies?: Record<string, string> };
};

const rootDependencies = readJson(path.join(ROOT, 'package.json')).dependencies ?? {};
const samples = fs.readdirSync(SAMPLES).filter((name) => fs.existsSync(path.join(SAMPLES, name, 'mod.json')));

describe('deps archive samples', () => {
    it('are the upstream libraries of the platforms Folia ships with a deps archive', () => {
        expect(samples.sort()).toEqual(['kugou', 'qq']);
    });

    it.each(samples)('%s pins its upstream as the root package.json does, and takes it from a deps archive', (name) => {
        const pkg = readJson(path.join(SAMPLES, name, 'package.json'));
        const dependencies = Object.entries(pkg.dependencies ?? {});
        expect(dependencies).toHaveLength(1);
        for (const [dependency, spec] of dependencies) {
            expect(spec, `${dependency}: 样例钉的版本和根 package.json 不同，升级上游时一起改`).toBe(rootDependencies[dependency]);
            expect(pkg.folia?.dependencies?.[dependency]).toBe('asar');
        }
    });
});
