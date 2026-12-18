import { expect, it } from 'vitest';
import { searchFailureLabel, searchFailureState } from '@/utils/searchFailureLabel';

it('renders a source-specific message when QQ rejects guest or backend search', () => {
    for (const cause of [{ upstreamCode: 2001 }, { errorKey: 'search.rejected', upstreamCode: 2001 }]) {
        expect(searchFailureLabel(searchFailureState('qq', new Error('failed', { cause })))).toBe('search.qqSearchRefused');
        expect(searchFailureLabel(searchFailureState('kugou', new Error('failed', { cause })))).toBe('search.error');
    }
    expect(searchFailureLabel(searchFailureState('qq', new Error('network timeout')))).toBe('search.error');
});
