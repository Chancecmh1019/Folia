# Partita 字元處理流程

這份說明用於描述 Partita 如何把一行歌詞變成最終螢幕上的分層文字。

## 當前程式碼入口

- renderer、sequential layout、快取與預熱：`VisualizerPartita.tsx`
- 模式 tuning 和 registry entry：`tuning.ts`、`entry.tsx`
- semantic/sticky/display layout units：`src/utils/lyrics/cjkSemanticLayout.ts`
- line transition / word reveal timing：`src/utils/lyrics/renderHints.ts`
- 當前/下一句預熱視窗：`src/components/visualizer/runtime.ts`

修改前先確認這些共享 helper 的契約；Partita 不直接重寫 parser，也不修改 `Line.words`。

## 術語定義

- `word`：歌詞解析器產出的原始計時詞，來自 `Line.words`。它擁有 `text`、`startTime`、`endTime`。
- `layoutUnit`：分行之前的佈局規劃單元，由 `buildPostLyricLayoutUnits()` 生成。它可能只包含一個原始 `word`，也可能包含一個 CJK 語義片語，或一個已經向前粘滯了標點的顯示單元。
- `isSemantic`：表示這個 layout unit 來自 CJK semantic grouping。它可以包含多個原始 `word`，但最終 display 時仍保留逐字 timing。
- `isSticky`：表示這個 layout unit 做過標點 / 縮寫粘滯。非 semantic 的 sticky unit 最終會合成一個 display word。
- `chunk`：Partita 裡的一行視覺 row。一個 chunk 是一段連續的 `layoutUnit`。
- `chunkWords`：一個 chunk 內包含的全部原始 `word`。Partita 用它保留原始時間邊界和結構資訊。
- `displayWords`：最終交給 `PartitaWord` 渲染的文字單元。標點粘滯後的單元可以變成一個 display word，CJK 語義單元仍然可以保留逐字 timing。
- `最終渲染分行`：由 `PartitaChunk` 渲染出來的可見行。每一行都有自己的 stagger、guide line 和 transform。
- `逐字渲染`：`PartitaWord` 的 glow layer 會把非 CJK display text 拆成字元做高亮動畫。body layer 仍然把整個 display word 作為一個文本 span 渲染。

## Step 1：從原始計時詞開始

Partita 從 visualizer runtime 拿到當前啟用的 `Line`。

關鍵欄位是：

- `line.fullText`：完整歌詞文本，用於測量和 layout cache key。
- `line.words`：解析器產出的原始計時 token。
- `line.renderHints`：行切換和詞高亮的 timing 提示，例如 fast 或 instant reveal。

在這個階段，Partita 不改寫解析器 timing。比如 `It’s unbelievable` 可能已經被解析成 `It`、`’`、`s`、`unbelievable` 這些分開的 token。

Partita 隨後會從 `getLineRenderHints(line)` 生成當前行的 render profile。這個 profile 統一決定：

- `lineRenderEndTime`：使用 `getLineRenderEndTime(line)`，作為整行最多可佔用的視覺時間邊界；
- `lineTransitionMode`：`normal`、`fast` 或 `none`，控制整行容器的進出場；
- `wordRevealMode`：`normal`、`fast` 或 `instant`，控制每個詞的 active end 和最小顯示時長；
- `wordLookahead`：為極短行和快速切換保留的預讀視窗。

因此 `PartitaChunk` 的 active end 不總是直接等於原始 `word.endTime`；當 render hint 要求 fast/instant reveal 時，仍然以統一的 render profile 為準。

## Step 2：建置 Post Lyric Layout Units

`buildSequentialColumns()` 會先呼叫：

```ts
buildPostLyricLayoutUnits(line, {
    semantic: tuning.useSemanticLayout,
    sticky: true,
})
```

這個函式是 parser 之后、Partita layout 之前的後處理層。它不改 `Line` 本體，也不改 `line.words`，只派生出 Partita 用來分行和顯示的 `layoutUnit[]`。

處理順序固定是：

```text
Line.words
  -> semantic grouping 可選
  -> sticky punctuation 固定開啟
  -> layoutUnit[]
```

當 `semantic: true` 時，會先嚐試 CJK semantic grouping。

當 `semantic: false` 時，會從單個 `word` 對應單個 layout unit 的結構開始。

當 `sticky: true` 時，會繼續做標點 / 縮寫粘滯。

layout unit 的結構是：

- `text`：這個 layout unit 表示的文本。
- `words`：這個 unit 內包含的原始計時詞。
- `startTime`：第一個原始詞的開始時間。
- `endTime`：最後一個原始詞的結束時間。
- `isSemantic`：這個 unit 是否是 CJK 語義分組，而不是普通單詞 token。
- `isSticky`：這個 unit 是否做過標點 / 縮寫粘滯。

## Step 3：統一處理標點粘滯

sticky punctuation 是 `buildPostLyricLayoutUnits()` 內部的第二階段。Partita 當前固定傳入 `sticky: true`。

接口拿到的 YRC 歌詞大部分情況下拆分粒度比較細，標點和英文縮寫字尾往往會被拆成單獨 token。這是上游行為，`parserCore` 會保留這些原始時間片，不對標點做全域性合併。因此 Partita 在 renderer layout 層處理顯示分組。

這一步是語言無關的。它發生在分行之前，所以被粘住的標點後面不會再被拆到不同視覺層裡。

目前處理的情況包括：

- 英文後置標點：`Hello` + `,` 變成 `Hello,`。
- CJK 後置標點：`世界` + `。` 變成 `世界。`。
- 英文縮寫：`It` + `’` + `s` 變成 `It’s`。
- 直接縮寫字尾：`we` + `'re` 變成 `we're`。

這一步只改變 layout / display 分組，不改變原始 timing。被合併後的 unit 仍然保留內部所有原始 `words`。

例如：

```text
Line.words:
It | ’ | s | unbelievable

layoutUnit[]:
It’s(isSticky, words=[It, ’, s]) | unbelievable
```

CJK semantic 和 sticky 也可以同時存在：

```text
Line.words:
世 | 界 | 。

layoutUnit[]:
世界。(isSemantic, isSticky, words=[世, 界, 。])
```

## Step 4：把 Layout Units 切成 Chunks

標點粘滯完成後，Partita 決定當前歌詞行最多能用多少個可見 row。

row 數量由可用高度決定：

- `availableHeight = windowHeight * 0.65`
- `targetRowCount = floor(availableHeight / baseRowHeight)`
- `actualRowCount = min(layoutUnits.length, targetRowCount)`

然后 Partita 會把連續的 `layoutUnit` 切成不均勻的 chunks。這裡故意不做完全平均，因為 Partita 想要的是手寫樂譜一樣的錯落感，而不是機械網格。

此時需要記住：

- 一個 `chunk` 就是一行可見 row。
- 一個 chunk 包含一個或多個連續的 `layoutUnit`。
- 標點已經在切 chunk 前粘滯完成，所以 `It’s` 不會再被拆成 `It`、`’`、`s` 三個不同 row。

## Step 5：生成 Chunk 後設資料

每個 chunk 會派生出這些資料：

- `chunkUnits`：分配到這一行的 layout units。
- `chunkWords`：這些 units 內的全部原始 words。
- `displayWords`：通過 `buildDisplayWordsFromLayoutUnits(chunkUnits)` 得到的最終可渲染文本單元。
- `config`：這一行的 transform 配置，例如 x 偏移、y 偏移、scale、rotate、passedRotate。
- `rowIndex`：這一行在當前歌詞行裡的位置。

`chunkWords` 和 `displayWords` 的職責不同。

`chunkWords` 保留原始 timing 細節。

`displayWords` 決定螢幕上哪些文本會作為一個整體物件被畫出來。

`buildDisplayWordsFromLayoutUnits()` 的規則是：

- `isSticky && !isSemantic`：合成一個 display word，例如 `It’s`。
- `isSemantic`：返回內部原始 words，保留 CJK 逐字 timing。
- 普通 unit：原樣返回內部 words。

## Step 6：用 PartitaChunk 渲染行

每個 chunk 會變成一個 `PartitaChunk`。

`PartitaChunk` 是行級 wrapper，負責：

- 行級 waiting、active、passed 狀態；
- guide line 的顯示和顏色；
- 行級 opacity、scale、x、y、rotate；
- 把 `displayWords` 對映成多個 `PartitaWord`。

這一行的 active 時間視窗仍然來自 `chunkWords`：

- 開始時間：chunk 內第一個原始 word。
- 結束時間：chunk 內最後一個原始 word。

這樣即使標點被合併顯示，動畫 timing 仍然基於解析器的原始資料。

## Step 7：用 PartitaWord 渲染 Display Words

每個 `displayWord` 會變成一個 `PartitaWord`。

`PartitaWord` 負責詞級動畫：

- waiting、active、passed 狀態；
- chunk 內的隨機詞級 transform；
- active color 匹配；
- body 文本渲染；
- glow 文本渲染；
- chorus ripple。

對於長度大於 1 的非 CJK display text，glow layer 會把文本拆成字元做高亮動畫。這只是視覺高亮層的逐字效果。body layer 仍然把整個 display word 放在同一個文本 span 里。

例如標點粘滯後：

```text
It + ’ + s -> displayWord "It’s"
```

最終 body 渲染的是一個包含 `It’s` 的 `PartitaWord`，而 glow layer 可以在內部繼續分別動畫 `I`、`t`、`’`、`s`。

## Step 8：最終螢幕結構

最終螢幕上的結構是：

```text
Line
  Column
    Chunk / 最終渲染分行
      PartitaWord / display word
        Body layer
        Glow layer
```

最重要的規則是：

```text
Parser words 提供 timing。
Layout units 負責分行規劃。
Sticky layout units 防止標點漂到不同視覺層。
Display words 決定最終可見文本物件。
PartitaWord 負責 display word 級動畫和 glow layer 逐字動畫。
```

## 預熱與快取

當前實現會把當前行的 `PartitaSequentialLayout` 快取在 renderer 內，並在 `shouldPreheatLine()` 判定下一句進入 `0.18s` 至 `1.2s` 的預熱視窗時提前建置下一句佈局。快取 key 包含歌詞文本、主題、視窗高度和 Partita tuning；快取只服務佈局產物，不改變 `Line.words` 的原始 timing。
