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
