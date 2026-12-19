import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { resolveDirectoryRows } from '../../../src/library/core/directory/directoryTree';
import LibraryTuiHomeRow, { type LibraryTuiDirectoryEntry } from '../../../src/library/suites/tui/LibraryTuiHomeRow';

const render = (id: string, name: string) => {
    const items = [{ id, name, type: 'cloud' }] as LibraryTuiDirectoryEntry[];
    return renderToStaticMarkup(React.createElement(LibraryTuiHomeRow, {
        index: 0,
        style: {},
        ariaAttributes: { 'aria-posinset': 1, 'aria-setsize': 1, role: 'listitem' },
        rows: resolveDirectoryRows({ displayItems: items }),
        displayItems: items,
        focusedRow: 0,
        selectedIds: new Set<string>(),
        hiddenIds: new Set<string>(),
        showSelection: false,
        accentBackground: '',
        accentColor: '',
        typeLabel: () => '雲盤',
        ignoredLabel: '',
        hiddenLabel: '',
        hideLabel: '',
        unhideLabel: '',
        onFocusRow: () => {},
        onActivateRow: () => {},
    }));
};

describe('TUI source type label', () => {
    it.each(['上傳內容', 'UPLOADS', 'アップロード', '업로드'])('uses the localized YouTube Music uploads label (%s)', (label) => {
        const html = render('ytm-uploads:test-user', label);
        expect(html).toContain(`opacity-60">${label}</span>`);
        expect(html).not.toContain('雲盤');
    });

    it('keeps the generic label for a different provider cloud collection', () => {
        expect(render('cloud', 'QQ Music')).toContain('opacity-60">雲盤</span>');
    });
});
