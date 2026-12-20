import { describe, expect, it } from 'vitest';
import type { BravaisHomeTool, BravaisHomeToolId } from '@/library/suites/bravais/bravaisHomeModels';
import { splitHomeTools } from '@/library/suites/bravais/BravaisSeamHomeTools';

// test/unit/library/bravais/bravaisSeamHomeTools.test.ts
// fb3：首頁窄縫的工具格固定四格（搜尋、設定、佇列、「⋯」），其餘進「⋯」——本頁籤的在前、app 級的在後。

const tool = (id: BravaisHomeToolId): BravaisHomeTool => ({ id, label: id, run: () => undefined });
const ids = (tools: readonly BravaisHomeTool[]) => tools.map(entry => entry.id);

describe('splitHomeTools', () => {
    it('keeps the stage (when offered), search, settings and queue in the dock in that order and moves the rest into the menu', () => {
        // useBravaisHomeChrome / BravaisHomeDirectory 給的順序：搜尋、本頁籤的、app 級的（佇列、播放頁、舞臺、設定）。
        const split = splitHomeTools(['search', 'directory', 'manage-hidden', 'queue', 'player', 'stage', 'settings'].map(id => tool(id as BravaisHomeToolId)));
        // fb11：舞臺模式開著（有 stage 這個工具）時舞臺入口排在工具格最前（單獨一行），不在「⋯」裡。
        expect(ids(split.dock)).toEqual(['stage', 'search', 'settings', 'queue']);
        expect(ids(split.page)).toEqual(['directory', 'manage-hidden']);
        expect(ids(split.app)).toEqual(['player']);
    });

    it('puts the Navidrome refresh with the page items and leaves out tools the host does not offer', () => {
        const split = splitHomeTools(['search', 'refresh-navidrome', 'player'].map(id => tool(id as BravaisHomeToolId)));
        expect(ids(split.dock)).toEqual(['search']);
        expect(ids(split.page)).toEqual(['refresh-navidrome']);
        expect(ids(split.app)).toEqual(['player']);
    });
});
