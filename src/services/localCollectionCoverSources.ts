import { getDirHandles } from './db';
import { fetchCoverBlob } from './coverCache';
import { isLocalCoverAssetUrl } from './localCoverAssetUrl';

// src/services/localCollectionCoverSources.ts
// 本地集合自定義封面的三個來源取圖片位元組：資料夾裡的 poster.png、使用者上傳的圖片、集合裡一首歌的封面；再統一縮到
// 合適的大小。只在設定那一刻讀一次，存下來的是位元組本身（library/core/collection/cover/localCollectionCovers.service），
// 之後與來源無關。要畫布、圖片元素與目錄控制程式碼，所以放在 services，不進 headless 的 library core；
// 一首歌該取哪幾張圖（純規則）由 core 的 resolveLocalSongCoverCandidates 算好再交進來。

/** 存下來的封面最長邊。集合封面最大也就鋪滿一張海報，1024 足夠，儲存也小。 */
export const LOCAL_COLLECTION_COVER_MAX_EDGE = 1024;
/** 不超過最長邊、體積也不大的 PNG / JPEG / WebP 原樣保留（不白白再壓一次）。 */
const KEEP_ORIGINAL_MAX_BYTES = 768 * 1024;
const KEEP_ORIGINAL_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);
/** poster 的候選檔名，按優先順序；大小寫不敏感。 */
const POSTER_FILE_NAMES = ['poster.png', 'poster.jpg', 'poster.jpeg', 'poster.webp'];

const encodeCanvas = (canvas: HTMLCanvasElement, type: string, quality: number) => (
    new Promise<Blob | null>(resolve => canvas.toBlob(resolve, type, quality))
);

/**
 * 把一張圖整理成要存的樣子：解碼失敗（不是圖片）時拋錯；最長邊超過 1024 或體積偏大時縮放並重新編碼為 WebP
 * （瀏覽器不支援 WebP 編碼時用 JPEG），否則原樣返回。
 */
export const prepareLocalCollectionCoverImage = async (source: Blob): Promise<Blob> => {
    if (source.size === 0) throw new Error('The image is empty.');
    const bitmap = await createImageBitmap(source);
    try {
        const longestEdge = Math.max(bitmap.width, bitmap.height);
        const scale = Math.min(1, LOCAL_COLLECTION_COVER_MAX_EDGE / longestEdge);
        if (scale === 1 && source.size <= KEEP_ORIGINAL_MAX_BYTES && KEEP_ORIGINAL_TYPES.has(source.type)) {
            return source;
        }
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(bitmap.width * scale));
        canvas.height = Math.max(1, Math.round(bitmap.height * scale));
        const context = canvas.getContext('2d');
        if (!context) throw new Error('Canvas 2D context is unavailable.');
        context.imageSmoothingQuality = 'high';
        context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
        const webp = await encodeCanvas(canvas, 'image/webp', 0.86);
        if (webp && webp.type === 'image/webp' && webp.size > 0) return webp;
        const jpeg = await encodeCanvas(canvas, 'image/jpeg', 0.88);
        if (jpeg && jpeg.size > 0) return jpeg;
        throw new Error('The image could not be encoded.');
    } finally {
        bitmap.close();
    }
};

type PermissionAwareDirectoryHandle = FileSystemDirectoryHandle & {
    queryPermission?: (descriptor: { mode: 'read' }) => Promise<PermissionState>;
    requestPermission?: (descriptor: { mode: 'read' }) => Promise<PermissionState>;
    values?: () => AsyncIterable<FileSystemHandle>;
};

/**
 * 找 poster 的結果：found 帶著檔案；missing 資料夾裡沒有；no-access 曲庫根目錄的讀取許可權沒給（再點一次會去要）；
 * unavailable 這個資料夾沒有儲存的目錄控制程式碼（讀不到磁碟上的資料夾）。
 */
export type LocalFolderPosterLookup =
    | { status: 'found'; file: File }
    | { status: 'missing' }
    | { status: 'no-access' }
    | { status: 'unavailable' };

/**
 * 在曲庫資料夾（路徑含根資料夾名，與 LocalSong.folderName 相同）裡找 poster.png / .jpg / .jpeg / .webp。
 * 讀的是匯入時儲存的根目錄控制程式碼（與重新掃描同一個）。requestAccess 為真時，沒有許可權就向使用者要（要在點選裡呼叫）。
 */
export const findLocalFolderPoster = async (
    folderPath: string,
    { requestAccess = false }: { requestAccess?: boolean } = {},
): Promise<LocalFolderPosterLookup> => {
    const [rootName, ...segments] = folderPath.split('/').filter(Boolean);
    if (!rootName) return { status: 'unavailable' };
    const handles = await getDirHandles();
    const root = handles[rootName] as PermissionAwareDirectoryHandle | undefined;
    if (!root) return { status: 'unavailable' };

    let permission: PermissionState = (await root.queryPermission?.({ mode: 'read' })) ?? 'granted';
    if (permission !== 'granted' && requestAccess && root.requestPermission) {
        permission = await root.requestPermission({ mode: 'read' });
    }
    if (permission !== 'granted') return { status: 'no-access' };

    let directory: PermissionAwareDirectoryHandle = root;
    try {
        for (const segment of segments) {
            directory = await directory.getDirectoryHandle(segment) as PermissionAwareDirectoryHandle;
        }
    } catch (error) {
        console.warn(`[LocalCollectionCover] Folder "${folderPath}" is not readable:`, error);
        return { status: 'missing' };
    }
    if (!directory.values) return { status: 'unavailable' };

    const candidates = new Map<string, FileSystemFileHandle>();
    for await (const entry of directory.values()) {
        const name = entry.name.toLowerCase();
        if (entry.kind === 'file' && POSTER_FILE_NAMES.includes(name) && !candidates.has(name)) {
            candidates.set(name, entry as FileSystemFileHandle);
        }
    }
    const handle = POSTER_FILE_NAMES.map(name => candidates.get(name)).find(Boolean);
    return handle ? { status: 'found', file: await handle.getFile() } : { status: 'missing' };
};

/**
 * 經 <img crossOrigin> 解碼再畫到畫布上取位元組：fetch 被拒（沒有 CORS 頭的圖床）時的退路，與取色讀封面畫素同一條路。
 * 畫布被汙染時 toBlob 拋錯，由呼叫方接住。
 */
const loadImageBlobViaElement = (url: string) => new Promise<Blob>((resolve, reject) => {
    const image = new Image();
    image.crossOrigin = 'anonymous';
    image.decoding = 'async';
    image.onload = () => {
        try {
            const canvas = document.createElement('canvas');
            canvas.width = image.naturalWidth;
            canvas.height = image.naturalHeight;
            const context = canvas.getContext('2d');
            if (!context || !canvas.width || !canvas.height) throw new Error('The cover image is empty.');
            context.drawImage(image, 0, 0);
            canvas.toBlob(blob => (blob ? resolve(blob) : reject(new Error('The cover image could not be encoded.'))), 'image/png');
        } catch (error) {
            reject(error);
        }
    };
    image.onerror = () => reject(new Error('The cover image failed to load.'));
    image.src = url;
});

const fetchSongCoverBlob = async (url: string): Promise<Blob> => {
    if (!isLocalCoverAssetUrl(url)) return fetchCoverBlob(url);
    const response = await fetch(url);
    if (!response.ok) throw new Error(`Local cover request failed: ${response.status}`);
    return response.blob();
};

/**
 * 取一首歌封面的原圖位元組：candidates 是這首歌的候選封面（core 的 resolveLocalSongCoverCandidates，按偏好排好，
 * 不帶尺寸——本地封面讀原尺寸資源，不是縮圖）。線上封面經封面快取同一條請求路徑（網頁版的代理）；請求被拒時
 * 退回經圖片元素解碼。首選的那張取不到時試下一張；都取不到拋錯。songId 只用於日誌。
 */
export const loadLocalSongCoverBlob = async (candidates: readonly string[], songId: string): Promise<Blob> => {
    let lastError: unknown = new Error('The song has no cover.');
    for (const url of candidates) {
        try {
            const blob = await fetchSongCoverBlob(url).catch(() => loadImageBlobViaElement(url));
            if (blob.size > 0) return blob;
        } catch (error) {
            lastError = error;
            console.warn(`[LocalCollectionCover] Failed to read a cover of song ${songId}:`, error);
        }
    }
    throw lastError;
};
