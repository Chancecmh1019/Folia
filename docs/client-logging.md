# 用戶端日誌

**繁體中文** · [English](client-logging.en.md) · [日本語](client-logging.ja.md) · [한국어](client-logging.ko.md)

## 查看、篩選與儲存

到「設定 → 開發者」開啟日誌面板，或在播放頁按 Alt+Shift+D 後選 Console。兩處共用同一記錄開關；關閉後不再收集面板日誌，桌面執行日誌也停止寫入。面板保留最近 1,000 筆；應用程式關閉後，不能再從面板取回該次記錄。桌面版可另外選擇寫入本機 `logs/runtime/`，預設不寫入。清除面板不會刪除已寫入的檔案。

先按清除，再操作一次以重現問題。用搜尋、層級和模組篩選，只複製相關時段。未選取個別列時，「複製」只取目前可見的列，不會複製完整緩衝區。模組與層級的靜音選擇會保留。

## 分享前檢查

桌面主程序送往面板的內容，以及桌面執行日誌檔案，會遮蔽程式辨識到的部分 Cookie 值。這不涵蓋所有憑證、網址或個人資料，且不能套用到渲染端面板自行收集的內容。公開回報前，請另行遮蔽 Cookie、Authorization 標頭、權杖、API 金鑰、內網位址、電子郵件、私人檔案路徑及分享網址。保留錯誤類型、來源、發生時間與重現步驟即可。

## 開發者記錄約定

直接使用 `console.log`、`info`、`warn`、`error` 或 `debug`。將無空白的 `[Module]` 放在行首，使用一致的子系統名稱。記錄具體的決策、結果及耗時，不要在每次畫面更新時重複記錄。不要先把憑證寫入日誌，再依賴遮蔽程序。

```js
console.info('[Audio] Playback initialization completed', { elapsedMs: 42 });
```

桌面主程序在載入記錄器後才會轉送內容，新視窗可取得最多 300 筆先前的主程序記錄。不要在記錄器開始前保存 `console.log` 的函式參考；請在寫入時呼叫它。渲染端也收集安裝記錄器後的視窗錯誤與未處理的 Promise 拒絕。

## 實作參考

- **One word, no spaces.** `[LocalLibrary]`, not `[Local Library]`. The parser stops at the first
  space, so a prefix with one in it is not a prefix.
- **Name the subsystem, not the file.** Readers mute `[Prefetch]`, not `prefetchService.ts:212`.
- **Be consistent.** Two spellings are two modules in the panel, and muting one leaves the other.
- **Only at the start.** `finished [after] a while` is prose and is treated as untagged.

## Lines from the desktop main process

Code under `electron/` logs the same way, with the same prefix, and its lines reach the same panel.
`electron/debug/debugHost.cjs` takes over the main process's `console` and hands each line to every
window that asks for them, along with the last 300 written before the window existed. The panel
places them by the time they were written, so the `[Ytm]` lines of both processes read in order.

Two limits:

- A line written before `createDebugHost` runs in `electron/main.cjs` is not seen.
- A module that kept its own reference to `console.log` from before that point writes past the
  takeover. Call `console.log(...)` at the moment of writing; for an injectable default, write
  `log = (...args) => console.log(...args)`, not `log = console.log`.

## What to log, and what not to

The panel exists for someone who has just seen something go wrong. Every line that is not
about that is in their way.

- **Log the decision, not the arrival.** "chose X because Y" survives being read a day later;
  "entering function" does not.
- **Log success as well as failure.** A subsystem that prints only when it fails cannot be
  confirmed to be working: silence means both "fine" and "never ran". This is not hypothetical —
  the automix stem gesture ran zero times for its entire life, invisibly, because success printed
  nothing.
- **Once per event, not once per render.** A line printed from a component body or a hot effect
  buries everything around it. Guard it with a `Set` of things already reported if you have to.
- **Numbers, not adjectives.** `14.1s in the model` can be compared against another machine.
  `slow` cannot.

## Reading it

Two doors, one recorder:

- **Settings → 开发者 (Developer)** — the log, plus the switch that stops recording entirely.
- **Alt+Shift+D** on the player page, Console tab — the same panel inside the debug overlay.

The switch governs both. Off means off at both doors: the overlay drops its Console tab entirely
rather than opening on an empty one, and the settings page keeps the panel — directly under the
switch — saying nothing is being kept. Neither door can imply the recorder is running when it is not.

The same switch governs the runtime log file (`logs/runtime/`, "Save to file" under it). The file
switch only decides whether what is kept is also written to disk: with the session log off nothing
is written, from either process, whatever the file switch says. The renderer owns the switch and
tells the main process, which remembers it for the lines it writes before a window exists.

One file is outside both switches: `logs/updater.log`, what the Windows updater says about checks and
downloads (`electron/updateLog.cjs`). A failed update, such as a differential download falling back to
the whole installer, is reported after the fact by people who never turned the developer log on, and
the updater writes a few lines a day. It is capped in size and keeps no signed download addresses.

In the panel:

| | |
|---|---|
| Search | Substring match over the whole line. |
| Level / Module | Dropdowns. Each entry carries its share of the log, so you can see what is drowning you. `None` then one module is the fast way to isolate one subsystem. The menu stays open while you pick, because muting is rarely one choice. |
| Selection | Click a line, shift-click for a range, ctrl/cmd-click to add or remove one. |
| Copy | The selection if there is one, otherwise everything currently visible — never the raw buffer. |
| Clear | Empties the buffer, so a problem can be reproduced against a clean log. |

Filter choices persist across sessions. They persist as **what you muted**, so a module added to the
app later shows up on its own rather than being silently filtered out by an old setting.

## The pieces

| File | Role |
|---|---|
| `src/utils/consoleLogBuffer.ts` | Patches `console`, parses the `[Module]` prefix, keeps the last 1000 lines, formats them for the clipboard. Also catches `window` `error` and `unhandledrejection`, which never go through `console`. |
| `electron/debug/debugHost.cjs` | Patches the main process's `console` and feeds its lines to the windows (`createPanelFeed`). Also owns the runtime log file. |
| `src/utils/consoleLogFilters.ts` | Persists muted modules and levels. |
| `src/components/shared/ConsoleLogPanel.tsx` | The panel — list, filters, selection, copy, and the off state. Take this if you need a log surface somewhere else; do not build a second list. |
| `src/components/modal/settings/pages/DeveloperPage.tsx` | Settings page host. |
| `src/components/DevDebugOverlay.tsx` | Player overlay host. |

`installConsoleLogCapture()` is called once from `src/index.tsx`, as early as possible — anything
logged before it is not recorded.
