# Library layouts: initial choice and fallback

[繁體中文](library-suite-choice.md) · **English** · [日本語](library-suite-choice.ja.md) · [한국어](library-suite-choice.ko.md)

## Distinguish the first choice from the fallback

If no layout choice has been saved, the source defaults to Bravais. A build may override the initial choice with `VITE_LIBRARY_INITIAL_SUITE`, but this does not replace a saved selection. Tests explicitly start with Grid, so their initial layout does not establish what a deployed build uses.

Grid is the compatibility fallback, not the first-run default. It renders when the selected ID is unknown, the selected layout is unavailable in the build, or the layout does not implement the current surface. Fallback is per surface. Bravais implements home, collection and artist; Grid can supply the account surface while the other surfaces stay on Bravais. The selector appears only when the build has more than one available layout.

## TUI is for development only

TUI requires a development build with `VITE_LIBRARY_TUI=true`. This variable alone cannot enable TUI in a production build. Do not list it as a general user-facing option.

## When adding a layout

Default-export a manifest from `src/library/suites/<id>/entry.ts` for discovery by the registry. The core owns data, state and action rules; the layout renders and maps input to core actions rather than fetching the same provider itself. Show actions that the layout declares and the core allows. A custom account surface must support sign-in, sign-in method selection and switch confirmation. Omit the surface until those actions are implemented so Grid can handle it.

Verify first launch, saved selection, an unknown ID, a missing surface, and a disabled development layout. Check playback continuity separately; registry tests cannot establish it.

[Full architecture reference](library-suites.md) · [`librarySuites.ts`](../src/library/core/suite/librarySuites.ts) · [`registry.ts`](../src/library/registry.ts)
