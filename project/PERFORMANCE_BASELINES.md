# Performance baselines

## Bravais library wall, 2026-12-14

Base revision: `de079a53d557cbe8b913af35fa3eb407aa3aeffa`. Linux x64 headless Chromium 158, 1280 × 800 at DPR 1, GPU acceleration disabled, same-origin fixtures only. The local production-mode build added the existing Bravais probe entry; the shipped bundle, a physical GPU, and real-device playback were not measured.

- Existing probe, solid walls and no visualizer: 500 and 5,000 synthetic tracks, 3 repetitions for idle and a wide pan. Median motion p95 in production mode was 16.8 ms idle for both sizes, and 83.2 / 66.7 ms while panning.
- An ABBA test temporarily disabled browser title read-back in the probe only. The 500-track median moved from 19.26 to 21.15 FPS, but 5,000 tracks went from 20.99 to 19.45 FPS. No reliable improvement, so the title correction was retained.
- Deterministic finite-edge regression: 12 trackpad-shaped wheel events requested movement past a fixed edge. The actual viewport never moved, but the shared pan layer forced 12 redundant culls. The revised Bravais path culls after clamping and performs zero; it still culls when movement crosses a real viewport boundary. This is a work count, not a general FPS claim.

Next: profile wide in-bounds movement on a representative device at matched settings and measure physical playback continuity, render performance, and memory before making larger changes.
