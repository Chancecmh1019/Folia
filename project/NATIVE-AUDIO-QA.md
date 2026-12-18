# Folia native audio QA
Only on the isolated preview hostname. In Search, select **Folia QA · 原創音源測試** and enter **Folia Sync Demo**.
Select the result and open the regular Folia lyric/stage view. The timed lines change at 0, 5, 10 and 15 seconds.
Pause and seek using Folia's controls. No iframe, third-party request, shared account or alternate player is used.

The original 20-second test track is a synthesized instrumental. The LRC contains clearly labeled QA cues, not lyrics attributed to a commercial recording.
The preview verifies Folia's real renderer, search, playback and lyric path with controlled inputs; it does not verify ytify catalog or audio access, QQ matching, or external-provider playback rights.
Do not merge this experimental fixture into Production. Keep the existing visible ytify manual pilot independent.

## ytify catalog adapter
The parser follows the `YTItem` and Songs filter from
[ytify types](https://github.com/n-ce/ytify/blob/main/src/types.d.ts) and
[ytify search state](https://github.com/n-ce/ytify/blob/main/src/store.ts).
It converts a song's stable ID, artist, title, album and duration into Folia's
native song data without taking a URL, passing through credentials, or accepting
video/playlist records. It is intentionally not connected to a remote
ytify API. The ready manual preview remains limited to the original QA fixture.
