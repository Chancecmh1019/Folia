const { app, BrowserWindow } = require('electron');
const windows = [];
app.whenReady().then(async () => {
  const button = '<button type="button" id="import">Import Folder</button><script>window.events=[]; document.addEventListener("click", e=>{if(e.target.id==="import")window.events.push({trusted:e.isTrusted, detail:e.detail})});</script>';
  for (const [title, position] of [['Folia probe target', 30], ['Folia probe cover', 120]]) {
    const win = new BrowserWindow({ width: 460, height: 350, x: position, y: position, title });
    windows.push(win);
    await win.loadURL('data:text/html,' + encodeURIComponent('<title>' + title + '</title>' + button));
  }
});
