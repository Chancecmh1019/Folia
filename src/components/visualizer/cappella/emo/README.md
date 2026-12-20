# Cappella 聊天表情圖片

此資料夾記憶體放供 Cappella 使用的內建聊天表情圖片。

執行時由上級 `../emoImages.ts` 通過 Vite `import.meta.glob` 自動載入目錄中的圖片檔案（png、jpg、jpeg、gif、webp、svg），檔名去掉副檔名後作為名稱，並生成 `builtin-*` id。當前內建資源包括 `happy1`、`love1`、`normal1`、`sleepy1`、`sleepy2`、`sleepy3`、`vibe1`、`vibe2`、`vibe3` 等；`pickRandomEmoImage()` 當前會從全集隨機選擇，`emotionHint` 僅作為未來篩選介面。

使用者上傳的自定義表情包不放入此目錄，而是由 `src/services/cappellaEmojiPack.ts` 經 `src/services/db.ts` 保存到 IndexedDB，並通過 Cappella 設定面板選擇或清空。

# disclaimer

資料夾中的圖片人物為 Folia 擬人形象(folia-chan)，任何與已有人物的相似之處純屬巧合。

這些表情圖片皆為 GPT Image2 模型生成，即AI生成的圖片。

這些圖片的版權不受本儲存庫程式碼的 AGPL-3.0 許可證的約束，任何人都可以自由地使用，修改和分發這些圖片，因為這些圖片是由 AI 模型生成的，而不是由人類藝術家創作的，因此不受傳統版權法的保護。

向所有曾上傳作品至網際網路的藝術家們致敬，他們的作品使得這些圖片的生成成為可能。我們鼓勵使用者尊重人類藝術家的創作，關注那些真正的藝術家和他們的作品。
