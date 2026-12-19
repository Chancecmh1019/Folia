#!/usr/bin/env bash
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
node --check electron/main.cjs
node --test project/distribution.test.cjs project/desktop-profile.test.cjs project/release-discovery.test.cjs project/release-install-trust.test.cjs project/release-contract.test.cjs
npm run typecheck
npm run test:unit -- --maxWorkers=2 --hookTimeout=20000 \
  test/unit/lyrics/enhancedLrcSerializer.test.ts test/unit/lyricExport/lyricExport.test.ts test/unit/settingsTransfer/settingsBundle.test.ts \
  test/unit/i18n test/unit/buildIdentity.test.ts \
  test/unit/electron/windowPlaybackHandoff.test.ts test/unit/electron/windowRebuildHandoff.test.ts \
  test/unit/library/app/libraryHomePort.test.ts test/unit/playback/personalFmLookahead.test.ts \
  test/unit/playback/queueReplaceRaces.test.ts test/unit/playback/currentSongRestoreRoutes.test.ts \
  test/unit/stores/personalFmStations.test.ts \
  test/unit/library/bravais/bravaisTiltCull.test.ts test/unit/library/bravais/bravaisSeamWheel.test.ts \
  test/unit/lyrics/lrcTimestamp.test.ts test/unit/lyrics/parserCore.test.ts test/unit/lyrics/timelineSplitter.test.ts \
  test/unit/automix/clipAnalysis.test.ts test/unit/prefetchAnalysisScope.test.ts test/unit/spotify/soloist.test.ts \
  test/unit/ytm/ytmWebSignIn.test.ts test/unit/ytm/ytmApiBridge.test.ts test/unit/ytm/ytmMetadataLanguage.test.ts \
  test/unit/ytm/ytmPrivateUpload.test.ts test/unit/ytm/ytmProvider.test.ts test/unit/lyrics/qqLyricProvider.test.ts \
  test/unit/onlineMusic/qqLoginMethod.test.ts test/unit/login/loginModuleKnowsNoPlatform.test.ts test/unit/worker/foliaRoutes.test.ts \
  test/unit/localSongEdit/metadataMatchDialogSearch.test.ts test/unit/lyrics/autoMatchBestLyric.test.ts \
  test/unit/electron/nativeTrafficLights.test.ts test/unit/sources/builtinManifests.test.ts test/unit/ytm/ytmRecommendations.test.ts test/unit/triage
