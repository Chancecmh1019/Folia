# 開發 Folium 首頁分頁

**繁體中文** · [English](home-tabs.en.md) · [日本語](home-tabs.ja.md) · [한국어](home-tabs.ko.md)

## 登錄與開啟

用 `folium.registries.homeTabs` 登錄一個完整頁面；Grid、Bravais 會在原生分頁後加入入口。TUI 不新增入口，但可用 `folium.ui.openHomeTab` 開啟。請用本模組的本機 ID，宿主會加上模組命名空間；未登錄或屬於其他模組的 ID 不能開啟。預設 `order` 為 500，同排序值依 ID 排列，不會改動原生分頁順序。以下範例只供開發測試，會在模組啟用時主動開啟頁面；正式模組可改由指令或使用者操作觸發。

```js
export default function activate(folium) {
  const page = folium.registries.homeTabs.register({
    id: 'notes',
    label: { 'zh-TW': '筆記', en: 'Notes', ja: 'メモ', ko: '메모' },
    order: 200,
    mount(container) {
      const field = document.createElement('textarea');
      field.setAttribute('aria-label', 'Notes');
      container.append(field);
      return () => field.remove();
    },
  });
  folium.ui.openHomeTab('notes');
  return () => page.unregister();
}
```

## 頁面容器與導覽

頁面在獨立的 ShadowRoot 中呈現。容器已有固定可用尺寸，內容需自行處理捲動，必要時設定 `min-width: 0` 和 `min-height: 0`。使用 `--folium-*` 主題變數，或從 `ctx.getTheme()` 和 `ctx.onChange()` 取得狀態；切換語言時會以新的 `ctx.locale` 重新掛載。宿主保留 32px 的自繪標題列拖曳區。

頁面開啟時，原生首頁保留掛載但暫停互動；頁面蓋過首頁的集合與目錄，登入視窗仍在其上。主動開啟集合會關閉模組頁面，瀏覽歷程還原則不會。不可用的原生分頁不會關閉目前頁面。模組應自行依帳號或來源狀態登錄與移除入口。

## 鍵盤與焦點

開啟後焦點移到頁首的對應分頁，再按 Tab 進入內容；若設定或指令面板仍持有焦點，宿主會等它關閉。Tab 從最後一個控件繞回返回按鈕，Shift+Tab 從返回按鈕回到末端。宿主會找開放的 ShadowRoot 與 slot 中的控件，但不會進入封閉的 ShadowRoot 或 iframe。關閉後，若焦點仍在頁面或已隨頁面消失，就交還給原本開啟頁面的元素。

Grid 首頁用 Tab 切換分頁，但頁面開啟後 Tab 留給頁面。Bravais 可用 F6 或 Shift+F6 切換原生及模組分頁，略過停用項；模組的輸入欄位不會觸發此動作。Ctrl+K（macOS 為 Cmd+K，不加 Shift 或 Alt）仍可開啟宿主指令面板。宿主不接管模組已用 `preventDefault()` 處理的 Tab 或 F6。

## 卸載與驗證

離開時執行 `mount` 回傳的清理函式。首頁暫時隱藏（例如切到播放頁）也會卸載內容，返回時若頁面仍開啟就重新掛載。移除目前入口或停用模組會返回原生首頁，舊的登錄控制物件不會移除同 ID 的新登錄。匯出視窗不會登錄頁面，直接開啟會回報 `ui-unavailable-in-export-context`。

先用[離線首頁範例](../../dev/folium/sample-home-tab/README.md)確認鍵盤、清理和入口移除；[播放控制範例](../../dev/folium/sample-playback-console/README.md)另示範音量、循環與佇列。這兩個未簽署的開發範例不會自動從預設模組資料夾載入。
