const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');

const source = file => fs.readFileSync(path.join(__dirname, '../src', file), 'utf8');

for (const file of [
    'utils/playbackSyncBridge.ts', 'utils/stagePlayerSnapshot.ts', 'utils/playbackNeighbors.ts',
    'components/app/playback/bridges/remoteQueueFeed.ts', 'hooks/useMediaSessionBridge.ts',
    'hooks/useObsBrowserSourcePublisher.ts', 'components/visualizer/useVisualizerRendererModel.ts',
    'library/suites/grid/shared/PolaroidCard.tsx', 'library/suites/bravais/bravaisProjection.ts',
    'library/suites/tui/LibraryTuiRow.tsx',
]) {
    test(file + ' routes music labels through the presentation boundary', () => {
        const text = source(file);
        assert.match(text, /traditionalMusicText\(/);
        assert.doesNotMatch(text, /(?:title|songTitle):\s*(?:currentSong|track|song)\??\.name/);
        assert.doesNotMatch(text, /YtmUploadPageAction|uploadPageUrl|ytmUploadPageUrl|openYtmUpload/);
    });
}
test('there is no separate upload player command', () => {
    assert.doesNotMatch(fs.readFileSync(path.join(__dirname, '../sources/ytm/main/ytmApiBridge.cjs'), 'utf8'), /play_upload/);
});
