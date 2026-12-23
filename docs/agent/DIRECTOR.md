# Director study · Folia

[Open the three self-contained studies locally](director.html). They use synthetic lines, a shared clock and no network. These studies are independent of the player. Choose one direction before production integration.

| Study | Composition | Trade-off |
| --- | --- | --- |
| 01 Orbit | Centered original and interlinear translation, slow orbital motion | Most readable on small displays |
| 02 Fold | Vertical Japanese next to horizontal Traditional Chinese | Needs fallback for long text and narrow screens |
| 03 Tide | Offset primary and echo against contour lines | Stronger movement, less room for long translations |

## Playback and rendering

Use the playback clock as the only source of time. A seeded section planner chooses one of six styles and five layouts per pack. Neighboring tracks avoid repeating the same pack. An exported plan is JSON containing section boundaries and choices, without lyric text or credentials. Derive progress from elapsed media time after every seek. Use line timing in the absence of words and a music-only scene in the absence of lyrics.

The current host exposes beat demand in `src/components/visualizer/beatClockTargets.ts`, accent analysis in `src/services/analysis/beatAccents.ts`, visible scene tracking in `src/components/visualizer/machi/shownScene.ts` and export viewport coordination in `src/services/electronVideoExport.ts`. Recheck these contracts after upstream integration. No stroke model or external renderer is included.

## Typography and input

Prefer embedded translations, aligned alternatives, then user edits. Keep AI off unless the listener consents to the exact text sent. Never generate word timings from line timing. Preserve embedded readings, make corrections local, and reflow narrow columns. Provide keyboard and pointer equivalents for preview, seeking, locking and saving a frame.

## Acceptance

Compare preview and export frames at matching timestamps. On the target Mac, measure 1080p frame time, quality fallback, memory after 50 changes, idle work while hidden and package size delta. Honor reduced motion and avoid flashing. Production behavior remains unverified until these checks run.
