import { chromium } from '@playwright/test';
import { createServer } from 'vite';
import fs from 'node:fs';
import assert from 'node:assert/strict';
const folder = '.git/d7-slice/';
fs.mkdirSync(folder, { recursive: true });
const server = await createServer({ configFile: false, server: { host: '127.0.0.1', port: 5347, strictPort: true },
    cacheDir: '.git/d7-vite', optimizeDeps: { entries: ['test/manual/director/index.html'], include: ['pixi.js', 'react', 'react-dom/client', 'framer-motion', 'react-i18next'] } });
await server.listen();
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader','--use-angle=swiftshader','--disable-background-timer-throttling'] });
try {
    const page = await browser.newPage({viewport:{width:1280,height:720}});
    page.on('console', msg => { if(msg.type()==='error')console.error(msg.text().slice(0,280)); });
    page.on('pageerror', err => console.error(err.message.slice(0,260)));
    await page.addInitScript(() => {
        const proto = WebGL2RenderingContext.prototype;
        const textures = new Set();
        for (const method of ['createTexture','deleteTexture']) {
            const original = proto[method];
            proto[method] = function(...args) {
                const result = original.apply(this,args);
                if (method === 'createTexture') textures.add(result); else textures.delete(args[0]);
                return result;
            };
        }
        window.textureCount = () => textures.size;
    });
    await page.goto('http://127.0.0.1:5347/test/manual/director/index.html');
    await page.waitForSelector('canvas', {timeout:40000});
    await page.waitForTimeout(900);
    const frame = (t, live=false) => page.evaluate(([time,power]) => window.frame(time,power),[t,live]);
    const save = async (id,t,live=false) => fs.writeFileSync(folder+id+'.jpg',Buffer.from(await frame(t,live),'base64'));
    const samples = Array.from({length:20}, (_,i)=>0.31+i*1.45);
    for(const [i,t] of samples.entries()){
        await save('s'+i,t);
        await save('e'+i,t+0.5);
        assert(!fs.readFileSync(folder+'s'+i+'.jpg').equals(fs.readFileSync(folder+'e'+i+'.jpg')));
    }
    for (let step = 0; step < 188; step++) await frame(step / 10);
    const reference = await frame(18.78);
    await frame(1);
    const seek = await frame(18.78);
    assert(reference === seek,'seek mismatch');
    console.log('20 different frame pairs; exact seek');
    const counts = [];
    for(let i=0;i<51;i++){
        await page.evaluate(async i => {
            window.swap(42+i*2);
            await new Promise(done => requestAnimationFrame(()=>requestAnimationFrame(done)));
        },i);
        await frame(1.11+i*0.001);
        counts.push(await page.evaluate(()=>window.textureCount()));
    }
    console.log('Texture counts',counts.join(','));
    assert(counts.at(-1) <= counts[0], 'texture growth after 50 swaps');
    if (process.argv.includes('--movie')) {
        await page.evaluate(()=>window.swap(42));
        await page.waitForTimeout(500);
        for (let i=0;i<720;i++) {
            await save(String(i).padStart(4,'0'),i/24,true);
            if (i%120===0) console.log('Rendered',i);
        }
    }
} finally {
    await browser.close();
    await server.close();
}
