import { createRequire } from 'node:module';
import { expect, it, vi } from 'vitest';

const { createUploadPlayer } = createRequire(import.meta.url)('../../../sources/ytm/main/uploadPlayer.cjs');

it('isolates the official player and clears its session when closed', async () => {
    const session = {
        clearStorageData: vi.fn(async () => {}),
        cookies: { set: vi.fn(async () => {}) },
        setPermissionRequestHandler: vi.fn(), setPermissionCheckHandler: vi.fn(),
    };
    const webContents = { session, on: vi.fn(), setWindowOpenHandler: vi.fn(), setUserAgent: vi.fn() };
    let closed = () => {};
    const win = {
        webContents, show: vi.fn(), loadURL: vi.fn(), setMenuBarVisibility: vi.fn(),
        once: (_: string, listener: () => void) => { closed = listener; },
        isDestroyed: () => false, destroy: vi.fn(() => closed()),
    };
    const player = createUploadPlayer(() => win);
    const account = { cookie: 'SID=fixture; SAPISID=sample', userAgent: 'Fixture' };
    await expect(player.open('bad&redirect=1', account)).rejects.toThrow();
    await player.open('upload00001', account);
    expect(win.loadURL).toHaveBeenCalledWith('https://music.youtube.com/watch?v=upload00001');
    expect(session.cookies.set).toHaveBeenCalledTimes(2);
    expect(webContents.setWindowOpenHandler.mock.calls[0][0]()).toEqual({ action: 'deny' });
    const preventDefault = vi.fn();
    webContents.on.mock.calls[0][1]({ preventDefault }, 'https://music.youtube.com.example/');
    expect(preventDefault).toHaveBeenCalledOnce();
    player.close();
    await vi.waitFor(() => expect(session.clearStorageData).toHaveBeenCalledTimes(2));
    expect(win.destroy).toHaveBeenCalledOnce();
});
