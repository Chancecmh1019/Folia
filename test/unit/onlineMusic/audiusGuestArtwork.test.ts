import { expect, it, vi } from 'vitest';
import { fetchAudiusGuestArtwork } from '@/services/onlineMusic/audiusGuestArtwork';

const address = 'https://v.monophonic.digital/content/bafybeic4lwepstlu44t5lmc65ksqrxe56jlzi/150x150.jpg';
const signal = new AbortController().signal;
const asJPEG = (input: Uint8Array<ArrayBuffer>) => new Response(input, { headers: { 'Content-Type': 'image/jpeg' } });

it('reads a bounded JPEG without HTTP cache, credentials, referrer or cross-origin redirects', async () => {
    const request = vi.fn<typeof fetch>(async () => asJPEG(Uint8Array.of(0xff, 0xd8, 0xff, 0xd9)));
    const blob = await fetchAudiusGuestArtwork(address, signal, request);
    expect(blob?.type).toBe('image/jpeg');
    expect(request).toHaveBeenCalledWith(address, expect.objectContaining({
        cache: 'no-store', credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer',
    }));
    await expect(fetchAudiusGuestArtwork('https://outside.example/a.jpg', signal, request)).resolves.toBeNull();
    expect(request).toHaveBeenCalledTimes(1);
});

it('does not retain failed, oversized, mislabeled or non-JPEG bodies', async () => {
    const request = vi.fn<typeof fetch>()
        .mockResolvedValueOnce(new Response(null, { status: 503 }))
        .mockResolvedValueOnce(asJPEG(new Uint8Array(128 * 1024 + 1)))
        .mockResolvedValueOnce(new Response(new Uint8Array([0xff, 0xd8, 0xff]), { headers: { 'Content-Type': 'image/png' } }))
        .mockResolvedValueOnce(asJPEG(Uint8Array.of(1, 2, 3, 4)));
    for (let i = 0; i < 4; ++i) await expect(fetchAudiusGuestArtwork(address, signal, request)).resolves.toBeNull();
});
