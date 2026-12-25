# Director frame capture

Run `node test/manual/director/capture.mjs --movie` with Chrome installed. The fixture mounts the production Director in Chromium, with the production Pixi lifecycle and synthetic timing. Capture output stays under Git metadata. Only run in a regular checkout with a .git directory.

The harness compares 20 pairs of frames, compares a stepped timestamp to a seek with live effects off and counts WebGL textures over 50 track swaps. The movie pass samples the component at 24 fps and uses a synthetic power envelope. Rendering speed on a software GPU is not a measurement of native playback performance. The separately synthesized soundtrack and MP4 are local review material.
