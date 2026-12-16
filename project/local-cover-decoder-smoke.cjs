const assert = require('node:assert/strict');
const path = require('node:path');

async function buildBrowserProbe(repo) {
    const { rolldown } = await import('rolldown');
    const bundle = await rolldown({ input: path.join(repo, 'src/services/localSongCoverSelection.ts'), platform: 'browser' });
    try {
        const { output } = await bundle.generate({ format: 'iife', name: 'CoverProbe' });
        const script = output.find(chunk => chunk.type === 'chunk');
        if (!script) throw new Error('The cover probe bundle is missing');
        return script.code;
    } finally { await bundle.close(); }
}

async function main() {
    const repo = process.env.FOLIA_SOURCE_ROOT ?? process.cwd();
    const { chromium } = require(path.join(repo, 'node_modules/@playwright/test'));
    const browser = await chromium.launch();
    try {
        const page = await browser.newPage();
        await page.setContent('<main>Folia cover decoder probe</main>');
        await page.addScriptTag({ content: await buildBrowserProbe(repo) });
        const inputs = ["iVBORw0KGgoAAAANSUhEUgAAAAQAAAADCAIAAAA7ljmRAAAAFElEQVR4nGPUD8hjgAEmBiSAwgEAIp4A877FOpwAAAAASUVORK5CYII=", "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAADAAQDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDiaKKK9M84/9k="];
        const results = await page.evaluate(async ([png, jpeg]) => {
            const blob = value => new Blob([Uint8Array.from(atob(value), chunk => chunk.charCodeAt(0))]);
            const result = [];
            for (const input of [png, jpeg]) {
                const checked = await CoverProbe.validateLocalSongCover(blob(input));
                const bitmap = await createImageBitmap(checked);
                result.push([checked.type, bitmap.width, bitmap.height]);
                bitmap.close();
            }
            const truncated = blob(png).slice(0, 33);
            const header = await CoverProbe.prepareLocalSongCover(truncated);
            let rejected = false;
            try { await CoverProbe.validateLocalSongCover(header); }
            catch { rejected = true; }
            return { result, rejected };
        }, inputs);
        assert.deepEqual(results, { result: [['image/png', 4, 3], ['image/jpeg', 4, 3]], rejected: true });
        console.log('PASS Chromium decoded valid PNG and JPEG and rejected truncated PNG after header preflight');
    } finally { await browser.close(); }
}
if (require.main === module) main().catch(error => { console.error(error); process.exitCode = 1; });
module.exports = { buildBrowserProbe };
