// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { EventEmitter } from 'node:events';
import { createRequire } from 'node:module';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it, vi } from 'vitest';
import { LocalMetadataDraft } from '@/components/modal/local-metadata/LocalMetadataDraft';

const require = createRequire(import.meta.url);
const { createId3WritebackSession } = require('../../../electron/id3WritebackSession.cjs');
const { inspectMp3, planId3Changes } = require('../../../electron/id3Mp3Preflight.cjs');

it('reopens a saved library title, writes only the chosen title to disk, and restores the exact original', async () => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    const dir = await mkdtemp(join(tmpdir(), 'folia-id3-reopened-editor-'));
    const file = join(dir, 'fixture.mp3');
    const title = Buffer.from('\0Disk title A', 'latin1');
    const artist = Buffer.from('\0Unchanged disk artist', 'latin1');
    const frame = (id: string, data: Buffer) => {
        const header = Buffer.alloc(10);
        header.write(id);
        header[7] = data.length;
        return Buffer.concat([header, data]);
    };
    const payload = Buffer.concat([frame('TIT2', title), frame('TPE1', artist)]);
    const original = Buffer.concat([Buffer.from([73, 68, 51, 3, 0, 0, 0, 0, 0, payload.length]), payload, Buffer.from([0xff, 0xfb, 0x90, 0x64]), Buffer.alloc(4096, 42)]);
    await writeFile(file, original);
    const owner = Object.assign(new EventEmitter(), { id: 22, isDestroyed: () => false });
    const session = createId3WritebackSession({ chooseFile: async () => file });
    let pending: Promise<unknown> | undefined;
    const follow = <T,>(operation: Promise<T>): Promise<T> => { pending = operation; return operation; };
    const previewId3Writeback = vi.fn((patch: unknown) => follow(session.preview(owner, patch)));
    vi.stubGlobal('electron', {
        previewId3Writeback, applyId3Writeback: (token: string) => follow(session.apply(owner, token)),
        restoreId3Writeback: (token: string) => follow(session.restore(owner, token)),
        discardId3Writeback: async (token: string) => session.discard(owner, token),
    });
    const host = document.createElement('div');
    document.body.append(host);
    const root = createRoot(host);
    let current = { title: 'Disk title A', artist: 'Different shown artist', album: '', track: '', disc: '' };
    const onApply = vi.fn(async (patch: { title?: string }) => { current = { ...current, title: patch.title ?? current.title }; });
    const render = (key: string) => act(() => root.render(React.createElement(LocalMetadataDraft, { key, current, onApply, language: 'en' })));
    const button = (label: string) => [...host.querySelectorAll('button')].find(item => item.textContent === label)!;
    const click = (label: string) => act(async () => { pending = undefined; button(label).click(); await pending; });
    try {
        render('before');
        await click('Edit metadata draft');
        expect(host.querySelector('h4')?.textContent).toBe('Edit MP3 file tags (ID3)');
        expect(host.textContent).not.toContain('open Folia on desktop');
        const input = host.querySelector('input:not([type="checkbox"])')!;
        act(() => {
            Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, 'Library title B');
            input.dispatchEvent(new Event('input', { bubbles: true }));
        });
        await click('Apply to Folia library');
        expect(onApply).toHaveBeenCalledExactlyOnceWith({ title: 'Library title B' });
        expect(await readFile(file)).toEqual(original);
        render('reopen');
        await click('Edit metadata draft');
        expect(button('Apply to Folia library').disabled).toBe(true);
        expect(button('Choose MP3 and preview file tags').disabled).toBe(true);
        act(() => (host.querySelector('fieldset input[type="checkbox"]') as HTMLInputElement).click());
        await click('Choose MP3 and preview file tags');
        expect(previewId3Writeback).toHaveBeenCalledExactlyOnceWith({ title: 'Library title B' });
        expect(host.textContent).toContain(dir);
        expect(host.textContent).toContain('Title: Disk title A');
        expect(host.textContent).toContain('Title: Library title B');
        expect(await readFile(file)).toEqual(original);
        await click('Write these tags to the MP3');
        const disk = await inspectMp3(file);
        expect(planId3Changes(disk, { title: 'Library title B', artist: 'Unchanged disk artist' })).toEqual([]);
        await click('Restore that backup');
        expect(await readFile(file)).toEqual(original);
    } finally {
        act(() => root.unmount());
        host.remove();
        vi.unstubAllGlobals();
        await rm(dir, { recursive: true, force: true });
    }
});
