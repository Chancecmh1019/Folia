import { useEffect, useState } from 'react';
import { fetchAudiusGuestArtwork } from '../../../services/onlineMusic/audiusGuestArtwork';

export function useSessionOnlyArtwork(address: unknown): string | undefined {
    const [entry, setEntry] = useState<{ address: unknown; url: string }>();
    useEffect(() => {
        if (typeof address !== 'string') return;
        const controller = new AbortController();
        let url: string | undefined;
        void fetchAudiusGuestArtwork(address, controller.signal).then(cover => {
            if (!cover || controller.signal.aborted) return;
            url = URL.createObjectURL(cover);
            setEntry({ address, url });
        }).catch(() => { /* Search stays usable with the default disc artwork. */ });
        return () => {
            controller.abort();
            if (url) URL.revokeObjectURL(url);
        };
    }, [address]);
    return entry && entry.address === address ? entry.url : undefined;
}
