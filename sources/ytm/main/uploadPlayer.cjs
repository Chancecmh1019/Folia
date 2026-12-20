'use strict';

const origin = 'https://music.youtube.com';

// The host grants a separate in-memory partition with no preload. Never load a renderer-supplied URL.
function createUploadPlayer(makeWindow) {
  let active;
  let generation = 0;
  let pending = Promise.resolve();
  function close() {
    generation++;
    if (active && !active.isDestroyed()) active.destroy();
    active = undefined;
  }
  async function launch(id, account, ticket) {
    if (ticket !== generation) return;
    const win = makeWindow();
    active = win;
    const contents = win.webContents;
    const jar = contents.session;
    win.once('closed', () => {
      if (active === win) active = undefined;
      pending = pending.then(() => jar.clearStorageData()).catch(() => {});
    });
    const navigation = (event, url) => {
      if (!url.startsWith(origin + '/')) event.preventDefault();
    };
    contents.on('will-navigate', navigation);
    contents.on('will-redirect', navigation);
    contents.setWindowOpenHandler(() => ({ action: 'deny' }));
    jar.setPermissionRequestHandler((_sender, _permission, respond) => respond(false));
    jar.setPermissionCheckHandler(() => false);
    contents.setUserAgent(account.userAgent);
    const current = () => ticket === generation && !win.isDestroyed();
    try {
      await jar.clearStorageData();
      for (const pair of account.cookie.split(/; */)) {
        if (!current()) return;
        const split = pair.indexOf('=');
        if (split < 1) continue;
        const name = pair.slice(0, split);
        await jar.cookies.set({ url: origin, name, value: pair.slice(split + 1),
          path: '/', secure: true, httpOnly: !/^(?:SAPISID|APISID|__Secure-[13]PAPISID)$/.test(name) });
      }
      if (!current()) return;
      win.setMenuBarVisibility(false);
      win.show();
      await win.loadURL(origin + '/watch?v=' + id);
    } catch {
      if (current()) {
        close();
        throw new Error('YouTube Music player could not open');
      }
    }
  }
  return {
    close,
    open(id, account) {
      if (typeof id !== 'string' || !/^[\w-]{11}$/.test(id)) return Promise.reject(new Error('Invalid upload'));
      close();
      const ticket = generation;
      const result = pending.then(() => launch(id, account, ticket));
      pending = result.catch(() => {});
      return result;
    },
  };
}
module.exports = { createUploadPlayer };
