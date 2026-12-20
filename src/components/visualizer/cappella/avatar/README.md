# Cappella 頭像

此資料夾記憶體放供 Cappella 使用的內建頭像。

執行時由上級 `../avatarImages.ts` 通過 Vite `import.meta.glob` 自動載入目錄中的圖片檔案（png、jpg、jpeg、gif、webp、svg），檔名去掉副檔名後作為頭像名稱，並生成 `builtin-avatar-*` id。頭像選擇按 seed、左右位置和 avatar index 穩定分配，不需要在這裡維護額外的登入檔。

使用者上傳的自定義頭像不放入此目錄，而是由 `src/services/cappellaAvatarPack.ts` 經 `src/services/db.ts` 保存到 IndexedDB，並通過 Cappella 設定面板選擇或清空。選擇 `color` 時不讀取圖片，選擇 `cover` 時可直接使用歌曲封面。

# disclaimer

資料夾中的圖片人物為 Folia 擬人形象(folia-chan)，任何與已有人物的相似之處純屬巧合。

這些頭像圖片皆為 GPT Image2 模型生成，即AI生成的圖片。

這些圖片的版權不受本儲存庫程式碼的 AGPL-3.0 許可證的約束，任何人都可以自由地使用，修改和分發這些圖片，因為這些圖片是由 AI 模型生成的，而不是由人類藝術家創作的，因此不受傳統版權法的保護。

向所有曾上傳作品至網際網路的藝術家們致敬，他們的作品使得這些圖片的生成成為可能。我們鼓勵使用者尊重人類藝術家的創作，關注那些真正的藝術家和他們的作品。
