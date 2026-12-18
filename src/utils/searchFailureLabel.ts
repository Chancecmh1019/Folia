const QQ_SEARCH_REFUSED = 'qq_search_refused';

export function searchFailureState(source: string, error: unknown): string {
    const detail = error && typeof error === 'object' && 'cause' in error
        ? error.cause : undefined;
    if (source === 'qq' && detail && typeof detail === 'object'
        && (('errorKey' in detail && detail.errorKey === 'search.rejected')
            || ('upstreamCode' in detail && detail.upstreamCode === 2001))) {
        return QQ_SEARCH_REFUSED;
    }
    return error instanceof Error ? error.message : 'search_failed';
}

export function searchFailureLabel(state: string | null): 'search.qqSearchRefused' | 'search.error' {
    return state === QQ_SEARCH_REFUSED ? 'search.qqSearchRefused' : 'search.error';
}
