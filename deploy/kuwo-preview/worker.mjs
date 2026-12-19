import folia from '../../worker/index.ts';
import { makeKuwoPreviewHandler } from './provider.mjs';
const handle = makeKuwoPreviewHandler();
export default {
    fetch(request, env) {
        const url = new URL(request.url);
        if (url.pathname.startsWith('/api/kuwo-preview/')) return handle(request, env);
        return folia.fetch(request, env);
    },
};
