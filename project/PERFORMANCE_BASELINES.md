# Performance baselines

No device performance measurements are recorded. A passing distribution test is not a performance result. Use upstream manual probes for lyric rendering, idle analysis, visualizer memory and cover-memory budgets after establishing a reproducible build. Record input media, platform, build commit, quality settings and equivalent before/after conditions.

## Lumière lyric word lookup — 2026-12-16

Local CPU microbenchmark, Node 24.24.0 on the Linux cloud runner. Same deterministic,
contiguous word spans and glyph counts in both implementations. Nine alternating
runs of 15,000 mappings per size, warm-up excluded; median elapsed milliseconds:

| Glyphs / word spans | Previous first-match scan | One-pass mapping |
| --- | ---: | ---: |
| 8 / 4 | 0.679 | 0.381 |
| 24 / 11 | 2.731 | 0.829 |
| 96 / 39 | 24.765 | 2.622 |
| 320 / 128 | 272.080 | 8.703 |

The before/after word-index arrays match, including gaps and clipped layouts. This
measures only glyph-to-word assignment when a lyric line enters the layout window,
not Windows FPS, GPU load, or total layout time. The change leaves textures, render
scale, antialiasing, timing, effects, and the animation schedule untouched.

## First-run performance check: packaged desktop acceptance

Status: **pending packaged testing**. Chromium regression coverage only
exercises the renderer and a mocked desktop bridge. It cannot establish
window stacking, GPU results, or persistence in an installed package.

Run on the exact release candidate using a new isolated OS account or a
disposable test machine. Never clear a regular profile or an existing library
to repeat first-run behavior. Record the app commit, OS, GPU, display scaling,
and the before/after render preference for each of Windows, macOS and Linux.

1. On first launch, open the performance check from the Ponder guide.
   Verify the actual desktop benchmark window becomes visible and frontmost.
   Launching it repeatedly must not leave duplicate benchmark windows.
2. Finish the benchmark and close it without applying a result. Verify the
   render preference remains unchanged, then skip the guide. Restart and
   confirm the guide stays dismissed for the current version.
3. On a separate clean profile, apply a recommendation explicitly. Verify
   the preference shown in Settings reflects that choice and survives a
   restart. If the recommendation is identical to the starting preset,
   record that result; it alone does not verify persistence of a change.
4. Switch between Settings categories and check for a blank-content flash.
   Native observations are separate from the mobile Web Chromium test.
