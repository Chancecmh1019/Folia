# 音樂庫導覽：返回與保留瀏覽狀態

**繁體中文** · [English](library-navigation.en.md) · [日本語](library-navigation.ja.md) · [한국어](library-navigation.ko.md)

## 返回不會刪除播放清單

音樂庫的集合與藝人頁會堆疊。「完成」清除的是該層的瀏覽狀態，不是播放清單、音樂檔案或播放佇列。頁面上明確的返回按鈕會呼叫 `onDone`：宿主清除篩選與焦點紀錄，也要求各套介面忘記這層的版面紀錄，然後返回。

Escape 在處理完較上層的介面之後，以 `onBack` 離開並保留紀錄。瀏覽器後退也會保留瀏覽紀錄。如果 Bravais 面板在導覽歷程最上層，返回或 Escape 會先關閉面板，不一定立即離開集合。

## 開啟另一個集合

再開目前的集合不會增加一層。從 A 開 B 後立刻再開 A，會當作回到上一層；如果 A 更深，則再加一個 A，不會刪掉中間的路徑。當後退尚未確認時，先不接受新的推入或跨層跳轉。

## 麵包屑與開發介面

麵包屑使用 `trail` 呈現每層。呼叫 `onPopTo(depth)` 時，`depth` 是要保留的層數，0 表示關閉整疊。遇到重複的集合，應以位置而非 ID 判斷；負值、非整數或不比目前深度淺的值不做事。跨層回退由宿主處理，不要自行先執行 `beforeBack` 或關閉套版面板。

套版可在歷程為自身面板記錄狀態。在這些同層紀錄之間切換不算離開集合。實際彈出時由宿主執行一次返回轉場；卸載前如果要寫回焦點，先核對瀏覽狀態的世代值，避免把剛清掉的紀錄寫回。

[完整架構參考](library-suites.md) · [`GridViewOverlayHost.tsx`](../src/library/app/GridViewOverlayHost.tsx) · [`collectionNavigation.ts`](../src/library/core/collection/collectionNavigation.ts)
