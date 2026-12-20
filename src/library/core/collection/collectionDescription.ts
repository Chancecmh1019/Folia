// src/library/core/collection/collectionDescription.ts
// 集合頁要顯示的描述（歌單簡介、專輯介紹……）取哪一份：與網格集合頁的資訊面板同一條規則——資源的詳情
// （CollectionResourceSnapshot.detail）蓋在集合描述（LibraryCollectionDescriptor）上，詳情裡帶了 description
// 欄位就以詳情為準（哪怕是空），否則用集合描述裡的。本地 / Navidrome 的集合描述裡這一欄是首頁卡片上的那行字
// （「資料夾」、專輯歌手、歌單所有者），網格照樣顯示，這裡也照樣給。
// 不解析 HTML、不改換行：文本原樣交給介面，介面按純文本（保留換行）顯示。只去掉首尾空白，空的當作沒有。

type DescribedCollection = { readonly description?: string };

/** 集合頁的描述；沒有（或只有空白）時為 undefined，介面據此不佔位。 */
export const resolveCollectionDescription = (
    descriptor: DescribedCollection | null | undefined,
    detail: DescribedCollection | null | undefined,
): string | undefined => {
    // 與網格的 `{ ...descriptor, ...detail }.description` 同義：詳情裡有這個欄位就用詳情的。
    const raw = detail && Object.prototype.hasOwnProperty.call(detail, 'description')
        ? detail.description
        : descriptor?.description;
    const text = typeof raw === 'string' ? raw.trim() : '';
    return text || undefined;
};
