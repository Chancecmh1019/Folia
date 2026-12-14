# Client logging

[繁體中文](client-logging.md) · **English** · [日本語](client-logging.ja.md) · [한국어](client-logging.ko.md)

## View, filter, and save logs

Open Settings → Developer, or press Alt+Shift+D on the player and select Console. Both use the same capture switch. Turning it off stops panel capture and desktop runtime file writes. The panel holds the last 1,000 entries in memory, so it cannot recover a closed session. The desktop-only option to save to local `logs/runtime/` is off by default. Clearing the panel does not remove existing files.

Clear the panel, reproduce the issue once, and narrow the output by search, level or module. Copy only the relevant interval. With no selection, Copy uses the current visible rows, not the whole buffer. Muted levels and modules are remembered.

## Review before sharing

Desktop main-process lines sent to the panel, and desktop runtime files, mask some recognized cookie values. This does not remove all secrets, URLs or personal data and does not cover what the renderer collects for its own panel. Before posting, remove cookies, Authorization headers, tokens, API keys, private network addresses, email addresses, private file paths and sharing URLs. Keep the error class, source, relevant timestamp and reproduction steps.

## Developer logging convention

Call `console.log`, `info`, `warn`, `error` or `debug` directly. Begin with a consistent subsystem `[Module]` tag without spaces. Log the decision, outcome and timing instead of repeating a line on every render. Never log credentials and rely on masking to remove them.

```js
console.info('[Audio] Playback initialization completed', { elapsedMs: 42 });
```

The desktop main-process feed starts after the recorder is installed; new windows can receive up to 300 earlier main-process entries. Do not capture a `console.log` reference before installation; call it when writing. The renderer also captures window errors and unhandled promise rejections after its recorder is installed.

## Implementation

- [`consoleLogBuffer.ts`](../src/utils/consoleLogBuffer.ts)
- [`consoleLogFilters.ts`](../src/utils/consoleLogFilters.ts)
- [`ConsoleLogPanel.tsx`](../src/components/shared/ConsoleLogPanel.tsx)
- [`debugHost.cjs`](../electron/debug/debugHost.cjs)
