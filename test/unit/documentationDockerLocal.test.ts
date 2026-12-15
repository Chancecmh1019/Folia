import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

const read = (relative: string) => readFileSync(new URL(`../../${relative}`, import.meta.url), 'utf8');
const blocks = (text: string) => [...text.matchAll(/^```bash\n([\s\S]*?)^```/gm)].map(match => match[1]);
const base = blocks(read('docs/deployment/docker-local.md'));

it.each(['', '.en', '.ja', '.ko'])('checks the local Docker guide commands (%s)', suffix => {
    const scripts = blocks(read(`docs/deployment/docker-local${suffix}.md`));
    expect(scripts).toEqual(base);
    expect(scripts).toHaveLength(2);
    expect(spawnSync('sh', ['-n'], { input: scripts.join('\n') }).status).toBe(0);
    const compose = read('deploy/docker/compose.yaml');
    const build = read('deploy/docker/compose.build.yaml');
    for (const file of scripts[0].matchAll(/-f (deploy\/docker\/\S+\.yaml)/g)) {
        expect(existsSync(new URL(`../../${file[1]}`, import.meta.url))).toBe(true);
    }
    for (const file of build.matchAll(/dockerfile: (deploy\/docker\/\S+)/g)) {
        expect(existsSync(new URL(`../../${file[1]}`, import.meta.url))).toBe(true);
    }
    for (const [key, port] of [['FOLIA_HTTP', 18080], ['FOLIA_SYNC', 13000]]) {
        expect(scripts[0]).toContain(`${key}_BIND=127.0.0.1`);
        expect(scripts[0]).toContain(`${key}_PORT=${port}`);
        expect(compose).toContain(`${key}_PORT:-${port}`);
    }
    expect(scripts[0]).toContain('config --quiet');
    expect(scripts[1].trim()).toBe('folia_compose down');
});
