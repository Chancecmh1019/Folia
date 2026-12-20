# Tempera 凝彩

網點圖形（screentone MG）風格的逐字歌詞 PV 模式。與 sonnet 同族——都是 Pixi runtime + 絕對時間驅動——但視覺路線完全不同。

這份說明從 `src/components/visualizer/README.md` 拆出來，那邊只留一個入口索引。

## 程式碼入口

- React shell / subtitle：`VisualizerTempera.tsx`；tuning 與 registry entry：`tuning.ts`、`entry.tsx`
- Pixi runtime（scene cache ±1、絕對時間驅動、無外部紋理）：`createTemperaPixiRuntime.ts`
  - runtime 只管生命週期、段落場景快取、換歌交接和每幀排程；shot 逐幀姿態 `temperaShotFrame.ts`，段落轉場選擇 / 當前 shot / 是否重建場景 `temperaSceneFrame.ts`，片尾海報 `temperaCreditsLayer.ts`，角標與擦除塊 `temperaOverlay.ts`，使用者圖片紋理池 `temperaImageTextures.ts`
- 段落 / shot / slice 編譯：`temperaProgram.ts`，型別與 `TEMPERA_SHOT_KINDS` 在 `types.ts`
- 排版區域 / 入場向量 / 鏡頭位移 / mood（純資料，無 pixi）：`temperaShotProfiles.ts`
- 構圖繪製：`compositions/*` 按族分文件，`temperaCompositions.ts` 註冊聚合
- 拼貼排版與測量：`temperaLayout.ts`、`temperaMeasure.ts`
- 運動求解：`temperaMotion.ts`、`temperaMotionEasing.ts`、`temperaEnterStyles.ts`
- 圖形語彙：`temperaHatch.ts`（純生成器）、`temperaShapes.ts`（Pixi Graphics 工厂）、`temperaBlocks.ts`（運動狀態）
- 文字反色：`temperaDifferenceFilter.ts`；scene 級 filter 掛載：`temperaSceneFilters.ts`；調色盤：`temperaPalette.ts`；鏡頭：`temperaCamera.ts`
- 畫布圖片池：`temperaImageLayer.ts`、`TemperaImageLayerControls.tsx`、`TemperaImageLayerDialog.tsx`、`useTemperaLayerImageThumbnails.ts`、`src/services/temperaLayerImages.ts`；整組 zip 匯入匯出 `src/services/temperaImageArchive.ts`
- 智慧動感模式「墨染奧行」：墨 `temperaInkFlash.ts`，景深與運鏡 `temperaDepth.ts`（見下面「墨染奧行」）

## 編譯期：段落、shot、slice

`tempera/VisualizerTempera.tsx` 負責 React shell/subtitle，`createTemperaPixiRuntime.ts` 建立 Pixi runtime（scene cache ±1、絕對時間驅動、無外部紋理）。與 sonnet 同族但視覺路線不同：`temperaProgram.ts` 編譯段落/shot；鏡頭共 121 种，分十三族：分割/色帶/框窗/海報/稀疏，加上 **cinema-shot**（各種畫幅比例的遮幅視窗，中間鏤空、按真實畫素比例 aspect-fit，所以「正方形」在任何顯示比例下都是方的）、**charm**（圓滑族，見下面「圓滑構圖族」）、**aperture / signal / corridor**（鏤空與幾何構架三族，見下面「鏤空族」）、**monolith / terrain**（粗野主義巨構兩族，見下面「巨構族」）和 **monogatari-blank**（物語系過場卡：整屏單色平塗 + 大字，profile 上標 `sharedDecor: false` 跳過貫穿線與 motif 疊加，否則那層裝飾會毀掉「留白卡」本身），定義在 `types.ts` 的 `TEMPERA_SHOT_KINDS`，排版區域/入場向量/鏡頭位移/mood 在 `temperaShotProfiles.ts`（純資料、無 pixi），繪製在 `compositions/*` 按族分文件、由 `temperaCompositions.ts` 註冊聚合；mood（quiet/neutral/loud）決定換氣段只取安靜構圖、副歌不取安靜構圖。預設每行按詞邊界切成 2~4 詞或 ~2.2s 的 `TemperaShotSlice`，所以一句歌詞會橫跨多個 shot；但兩個緊挨著的單字中文詞之間不切（否則「我/想/您」三個單字詞會被 2~4 詞的目標拆到兩個 shot 裡），這種粘連最多把 shot 撐到 3.2s；開啟 `wholeLineLyrics` 後則以完整 `Line.fullText` 為單位建置 shot，代價是極長歌詞會由現有 fit loop 自動縮小字號；此時單行段落整行都在鏡頭裡，邊角碎字與水印改從全曲其他行取，絕不重複畫面上已有的字，全曲只有這一行時就不畫裝飾。shot 之間由 runtime 直接交接（上一個 shot 沿 flowAngle 繼續推出畫面、下一個從上游推進來，兩者在 handoff 視窗內同屏重疊）；handoff 時長為 shot 時長的 0.3（鉗在 0.4~1.1s），不再有 shot 級的場景轉場；flowAngle 以垂直為主軸，交接因此讀作縱向長鏡頭而非切換。段落轉場為 `block-wipe`/`camera-pan`/`shape-carry`。間隙（≥1.2s）會被編譯成 **bridge shot**：無歌詞、只有構圖的 shot，按 ≤5s 切成 1~3 個，走和普通 shot 完全相同的交接/鏡頭/裝飾機制，所以器樂段落一直在動，段落轉場的出畫側也始終有內容。此外平移類轉場需要「另一頭」有東西接：段落邊界經常落在沒有歌詞的間隙裡，所以轉場視窗內會**預卷**下一個段落的 scene（`block-wipe` 除外——它的 enter 階段是揭開遮罩，必須在邊界之後），同時 `compileTemperaProgram` 把每段首個 shot 的 startTime 提前到上一段的轉場起點（不越過上一段的 endTime），讓新構圖在間隙裡就開始搭建；逐字時序完全不受影響。scene 容器開 `sortableChildren` 並按段落序號排 zIndex。轉場邊緣仍可能短暫露出 shell 背景，這是已知且**接受**的取捨，運動感優先於邊緣覆蓋，不要為了補邊去掉平移。

## 排版

`temperaLayout.ts` + `temperaMeasure.ts` 做拼貼式排版：分詞（走 `utils/lyrics/wordSegmentation.ts`，使用者為這首歌存過精細分詞就用那份，否則 icu-folia 的預設分詞——Intl.Segmenter 打底、中文換成 jieba、日文換成 BudouX，切出的是「實詞＋後面粘著的虛詞」這一級，見 `utils/lyrics/icuFolia`）**只用來定字號層級**，不影響字間距——詞間只有在原文確實有空白（比對 `startOffset`/`endOffset`）時才給一個空格寬，CJK 的分詞邊界只留 0.035em 視覺微距；每行一個 hero 詞放大到 1.34~1.6×、其餘壓到 0.7~0.86×，形成視覺重心，行高 1.02~1.12 保持緊湊，每字有獨立入場向量，並按詞從 `temperaEnterStyles.ts` 的 7 種入場方式裡選一種——以**方向變體**為主（slide 用鏡頭自身向量，from-left/right/above/below 換來向，swing 額外帶旋轉，stamp 是唯一的原地樣式）；所有變體共用排版算好的同一段位移距離、且等比縮放，長距離飛入和單軸拉伸都刻意去掉了——整詞同一種，相鄰詞不同，所以一句話是被「拼」上去而不是統一滑入；有位移的樣式還會拖出 2 層運動浮影（`echoLayer`，不參與反色）；`decor.watermark` 是編譯期選出的超大裝飾詞，取自本 shot 沒在排的詞，放在**反色層之下**，於是歌詞壓過它的筆畫時會翻色；關鍵字著色走共享的 `wordColoring.ts`（`theme.wordColors`，無獨立開關），命中的字帶 `color` 並渲染到 textLayer 之上的 **keywordLayer**——那層不掛 difference filter，否則主題色會被反色抹掉。

## 大面積色塊與鏡頭

`temperaBlocks.ts` 繪製大面積色塊 MG 併兼作轉場引導，`temperaCamera.ts` 只做 shot 級鏡頭（不追蹤逐字），`temperaPalette.ts` 從主題派生 duo/mono/gradient 調色盤；gradient 模式用 `extractRepresentativeColors` 對封面精確取色，再把每個取到的色向主題色（accent/secondary/primary/ink）混合 32%——封面仍佔主導，但主題不會在最顯眼的時候被完全丟掉；無封面時直接用主題色。把取到的色按亮度排序後逐個拉到 paper→ink 階梯的對應檔位（`matchLuminance`），得到四色漸變 ramp，再由 `drawPolygonFill` 用 pixi `FillGradient` 做線性填充——每個形狀的漸變會向它自己那一檔 tone 混合 50%，所以構圖的明暗結構不會被漸變沖掉。文字另有一套 `textGradient`：**不**壓到 ink 階梯上（那會把彩度洗掉），只強制與 paper 的亮度差 ≥88，這套 ramp **不是替換文字顏色，而是作為 tint 傳給 difference filter**：著色器仍然逐畫素決定 ink/paper，再把這個結果的**色相**換成 ramp 上對應位置的色、**亮度保持不變**（`toneLuminance / tintLuminance`）。gradient 模式因此既有封面色又保留反色的可讀性保障——繞開 filter 直接給字上色會把這個保障扔掉，而補描邊解決可讀性又不符合這個模式的風格。ramp 按 filter 自身 bounds 的橫向位置取樣，所以顏色沿整行掃過。後處理複用 sonnet 的純 GLSL filter（`sonnetLensFilter`/`sonnetGlitchFilter`/`sonnetPrintFilters`），其余不交叉引用。**這些 filter 一個都沒設 `resolution`，而 pixi 的預設值是硬編碼的 `1`**——直接掛上去等於把整個 scene 按 1x 光柵化再拉伸到 `textureResolution`（預設 1.5）的畫布上，網點、細線和文字全部變軟，也就是「開了後處理反而更糊」。現在 scene 上每個 pass 的 resolution 統一由 `temperaSceneFilters.ts` 的 `resolveTemperaPassResolution` 決定：預設 `'inherit'`（跟隨畫布），新設定 `postProcessTextureCompression`（**預設關**）則壓回 `min(1, textureResolution)` 再拉伸，也就是舊行為，留給填充率吃緊的機器。pixi 對同一個數組裡的 filter 取 **resolution 最小值**，所以整條鏈必須統一設定——不能只給其中幾個設。轉場模糊同理由 `resolveTemperaTransitionBlurResolution` 取「所在 pass 的一半」（預設 0.75、壓縮時 0.5），而不是寫死 0.5：寫死的話 1.5x 的畫面會在模糊剛掛上（strength 還看不出來）的那一幀直接掉到四分之一。

### 色塊進場節奏

色塊的 delay/span 是 shot 時長的比例（`resolveShotPacedDuration` 鉗在 0~1.4s / 0.7~2.6s），因此動畫節奏跟著歌詞行推進；這裡的「shot 時長」必須取 `shot.lyricEndTime` 而不是 `endTime`，理由見下面的「原始時間資料」。

## 逐字時序

改這一段之前先讀「原始時間資料是怎麼來的」：螢幕上每個字的 start/end 大部分不是源資料，而是詞/音節時長的等分結果，未被 parser word 覆蓋的字素還帶著零時長，很多看起來像動畫 bug 的現象根子在這裡。

### 原始時間資料是怎麼來的

逐字時間**几乎全是合成的**：`buildLineGraphemeTimeline` 只保證詞/音節邊界，詞內是等分攤開，而兩個 parser word 之間沒被覆蓋的字素（空格、標點）會被塞成**零時長並釘在後一個詞的 startTime**。空格在排版階段被跳過，標點不會——所以 `buildTemperaSegments` 粘標點時**必須給它重新計時**（只重定零時長的那些，有真即時間的保持原樣），否則逗號會和它後面那個詞一起入場、還把所在 segment 的 endTime 拖到那裡去，進而汙染整個 shot 的落位時刻。同理，「當前字」的凸起要跟著 `[startTime, endTime]` 這個真實區間走（起振→保持→衰減），不能從 startTime 起算倒計時：那樣零時長的標點也會各彈一下。`shot.endTime` 是**平鋪**出來的下一個 shot 起點（收尾 shot 還會頂到段落 render tail），並不是歌詞結束；凡是按歌詞節奏走的東西——色塊和圖片的進場 stagger——都要用 `shot.lyricEndTime`，否則間奏前那個 shot 會拖成好幾秒、色塊慢吞吞地進而文字早就落位了；而沿 flow 的持續 creep 仍然用 `endTime`，不然長 shot 會在後半段整個凍住。

### 入場視窗與 `glyphSettleStretch`

運動統一走 `temperaMotion.ts`（cubic-bezier 緩動 + 逐字 solver）。逐字入場視窗 = `0.34s + (本 shot 歌詞結束 − 該字 startTime − 0.34) × SETTLE_STRETCH`。`SETTLE_STRETCH` 是唯一的旋鈕，已經開放成 tuning `glyphSettleStretch`（預設 0.5），兩端都實測過：**0** 等於每個字都拿同樣的短視窗（快歌裡每字 0.09s 內走完 80% 行程然後停住，很有打擊感；但慢歌整句在第一秒內全部落位，之後徹底靜止）；**1** 等於整個 shot 精確落在歌詞結束那一刻（慢歌全程都在動；但快歌的平均「落位後靜止時長」歸零，全部字一直在飛，讀起來是糊的）。預設 0.5：快歌裡過半的字在切鏡前已經靜止，慢歌的入場仍然鋪到句子深處；歌單節奏差異大的時候使用者可以自己撥。注意它和 `glyphMotion` 不同——後者求解器每幀現讀，這個是在排版階段烘進 `settleTime` 的，所以必須進 `requiresSceneRebuild`。視窗對 startTime 單調遞減，落位時刻也保持遞增，所以是一道掃過去並收住的波，不會來回。目標是 **shot 內的歌詞結束時間**：預設切分模式下不能照源行末尾去拉，否則 shot 都交接完了字還在往裡飄；整句模式下 shot 的歌詞結束時間自然就是該行末尾。傳進 `resolveTemperaLayout` 的 `lines` 始終是這個 shot 自己的 slice 集合，同 shot 內的多個 slice 按同一個末端排期。入場曲線極度前重，所以長句是「一記果斷的開場 + 長時間的慢爬」而不是慢吞吞地飄進來。**但透明度和殘影不能跟著拉長**（`MAX_REVEAL_WINDOW`，1.35s）：字在移動過程中必須是可讀的，殘影拖過整句會變成糊而不是動感；短到夠不著這個上限的入場行為完全不變。

### 唱完之后的 release

唱完的字進入 **release** 階段而不是就地凍住：從「唱完 / 落位」中較晚的一刻起，整塊文字以自身中心為基準**緩慢拉開字距**（每字位移 = 它到塊中心的偏移 × 5.5%），斜坡長度等於該字所在**整句的時長**（不超過它）。刻意做成剛性的中心外擴——無浮動、無旋轉、無縮放——飄移式的運動會和這個模式的確定性排版相矛盾；位移嚴格平行於自己的力臂且有上界，版式形狀完全不變，只是間距變鬆。

## 運動與交接

每個 shot 有 `flowAngle`，相鄰 shot 只小幅轉向，色塊進出場、鏡頭位移和轉場（`block-wipe`/`camera-pan`/`shape-carry`）都沿同一方向，所以邊界是「接力」而不是硬切；`block-wipe` 的色塊按 0..2 連續行程掃過，1 為滿覆蓋，場景在滿覆蓋瞬間切換。

## 網點圖形層

視覺層為「網點圖形」語言：`temperaHatch.ts` 是純函式生成器（斜線 hatch、抖動塗鴉折線、重複符行列、貫穿斜線、紙面點陣），`temperaShapes.ts` 把它們變成靜態 Pixi Graphics，`temperaCompositions.ts` 按 shot kind 組合構圖，`temperaBlocks.ts` 只保留 enter/exit 運動狀態。每個 shot 的 `decor`（motif、hatch 角度、貫穿線數量、碎字）在 `temperaProgram.ts` 編譯期由 seed 定死，渲染層零隨機。

## 圓滑構圖族（charm）

氣泡、雲朵窗、心形、kirakira 四芒星、花瓣扇、蕾絲波邊、緞帶 + 蝴蝶結、圓角貼紙板、柔光放射（`bubble-drift`/`cloud-window`/`heart-burst`/`sparkle-field`/`petal-arc`/`scallop-band`/`ribbon-loop`/`round-plate`/`halo-burst`，繪製在 `compositions/temperaCharmCompositions.ts`）。**其他族都是用直邊切開畫面，這一族相反：底面保持整塊平塗，圓形放在上面**，所以字讀作印在貼紙上而不是跨在分割縫上；也因此每個形狀都保留 ink 描邊——沒有描邊的柔和形狀會化進底色，反色 filter 就沒有邊可切。曲線幾何在 `temperaCurves.ts`（和 `temperaHatch.ts` 同一套純函式約定：無 pixi、無 `Math.random`，一律輸出扁平多邊形），**凸性是硬約束**：`buildHatchLines` 靠半平面裁剪，只有 `ellipsePolygon` / `roundedRectPolygon` 能進 `drawHatchFill`，心形、星形、波邊、緞帶都是凹多邊形，只能填充和描邊（pixi 用 earcut 三角化，填充是安全的）。圓的集合走 `drawDiscs` / `drawRings`：**一整片氣泡是一個 Graphics 節點**（否則十幾個節點會各自進 block 動畫器），節點 pivot 落在自身包圍盒中心，`drift` 才是原地呼吸。同理，凡是要 `drift` 又不在畫面中心的形狀（散落的小心、星、花蕊），必須用 `ctx.createGroup(0, x, y)` 放到定位組裡、幾何按區域性座標畫——`drift` 是繞節點自身原點縮放和旋轉的，直接按絕對座標畫會讓它繞畫面原點公轉。

## 鏤空族（aperture / signal / corridor）

三族共用一件事：**色塊層上真的挖洞**，洞里露出 shell 的背景層（`VisualizerBackgroundRenderer`，封面/shader，會隨音訊動）。能這麼做是因為 runtime 的 `app.init` 用 `backgroundAlpha: 0`，pixi 畫布本身是透明的。共用工具在 `compositions/temperaCutout.ts`，挖洞走 `temperaShapes.ts` 的 `drawPolygonFillWithHoles`（pixi `GraphicsContext.cut()`）。

- `aperture`（10 种，`temperaApertureCompositions.ts`）：一張平塗鐵板 + 一個洞，洞的形狀就是整個構圖——圓孔、橫縫、膠片齒孔與片門、十字、百葉、玫瑰窗、階梯方孔、楔形、篩孔。
- `signal`（10 种，`temperaSignalCompositions.ts`）：幾何儀表盤——準星、刻度盤、人字跑帶、計數列、焦點網格、貫穿軸、頻閃板條、套版錯位、放射梳、取景括號。規矩的裝飾圍著**一個重心塊**，重心塊是畫面裡唯一允許喧譁的東西，字與它同框而不是躲開它。部分構圖把洞打在重心塊上。
- `corridor`（10 种，`temperaCorridorCompositions.ts`）：**沿 flow 方向開的通道**。這一族是為交接做的：相鄰 shot 沿 flow 互相滑過，平行於 flow 的通道在滑動中還是同一條通道，接縫就不讀作剪輯，背景層也一直從移動的開口裡透著，而不是每切一次閃一下。所以這族的開口兩端一律伸出畫外——有端點的通道就是一個「形狀」，形狀會暴露剪輯點。

### 四條硬約束

1. **字不能壓在洞上。** 反色 filter 讀的是 pixi 的渲染結果，而 DOM 背景層在 WebGL 之外——洞里 filter 只能讀到那層 0.35 的紙霧，判定出 ink，然後這個 ink 得自己在任意封面上活下來。深色封面 = 讀不了。所以每個 kind 的 `region` 都是貼著自己那個洞排的，`test/unit/visualizer/temperaCutout.test.ts` 按取樣點鎖死這條：region 上每一點都必須被某個不透明填充蓋住（可以是底板，也可以是蓋在洞上的實心塊，如 `bridge-span` 的橫跨帶、`ring-eye` 的輪轂）。
2. **洞要打穿到底才是窗。** 只在上層形狀上 `cut` 出來的洞露的是下面的底板，不是背景（`axis-caps` 的軸孔、`offset-plate` 的套准孔因此**底板和每塊板打同一個洞**）。反過來，`dial-scale` 的表圈不能用「圓盤挖洞」做——輪轂要托字，必須是實心底板，所以那圈用 `annularSectorPolygon` 畫成實心環。
3. **一個挖洞節點只能有一條 fill 指令。** pixi 的 `cut()` 會往回找最近兩條指令掛洞，第一個洞掛上以後那條分支**沒有 break**，於是第二個洞會順帶掛到再上一條 fill/stroke 上。`drawPolygonFillWithHoles` 因此自己新建 Graphics、只畫一次 fill，洞的描邊一律另起節點（`addHoleLip`）。
4. **通道角度取 flow 的一半。** 原始 flowAngle 最多偏離垂直 ~14°，一條貫穿畫面的通道兩端會因此橫向走 ±90px，足以把開口挪到字底下；而 region 是寫死的資料。`channelAxis()` 把傾角朝自身垂直軸收一半，方向還在、橫移減半，一次交接位移下的殘差只有幾個畫素。同理 `acrossFlow()` 會把法向統一到 +x 半邊——flow 有時朝上有時朝下，不歸一化的話「向右偏移」會隨 shot 翻面。

## 巨構族（monolith / terrain）

粗野主義：**一個大到畫框裝不下的啞光體量**，被畫框裁掉一部分，字壓在它的輪廓線上。共用語彙在 `compositions/temperaMonolithKit.ts`——體量本體、貫穿全畫的細測量線、體量某一面的密排肋線、兩個對角的角標、一段游離的線框輪廓。

- `monolith`（10 種）：物件式體量——`apex-mass` 大三角、`ziggurat` 階梯塔、`slab-wall` 牆板、`cantilever` 懸挑梁、`pylon-pair` 雙柱門（柱間鏤空）、`bunker-slit` 掩體觀察縫（鏤空）、`plinth-stack` 基座壘疊、`buttress-run` 扶壁列（間隙鏤空）、`void-core` 巨塊掏空、`shear-block` 斜切錯位。
- `terrain`（10 種）：結構與地形——`ridge-line` 山脊、`chasm` 裂隙（鏤空）、`overhang` 壓頂、`step-well` 階梯井（井口鏤空）、`pier-row` 橋墩列（水面鏤空）、`revetment` 護坡、`tower-crop` 塔身局部、`lintel` 過梁、`rubble-fan` 碎塊扇、`gnomon` 方尖與投影。

### 三條約束

1. **每個體量至少有一側伸出畫外。** 四條邊都在畫內的實體讀作「紙上的一個圖形」，同一個實體被畫框裁掉才讀作「大到裝不下」——這就是這一族的全部效果。
2. **字壓在輪廓上，不是躲開它。** 底面是實心的構圖，`region` 一律騎在體量的輪廓線上（`apex-mass` 的三角頂尖正好頂進字框下沿、`ridge-line` 跨山脊、`slab-wall` 跨牆邊）——半個字在體量上半個字在外，正是反色 filter 最出效果的地方。只有當構圖把底面開給背景時（`pylon-pair`/`buttress-run`/`pier-row`/`step-well` 等），region 才整體挪到體量上，理由見「鏤空族」。
3. **裝飾必須細。** 測量線 1px/0.45、角標 1.6px、肋線是 hatch——巨構一旦被裝飾圍起來就不再巨大。肋線只畫在體量的**一個面**上（兩面就成了材質而不是受光面），而且 `addFaceRuling` 收的必須是**凸**多邊形（`buildHatchLines` 靠半平面裁剪），所以階梯狀體量要單獨傳一塊凸的切片進去。

## 文字反色

文字反色由 `temperaDifferenceFilter.ts` 完成：它宣告 `blendRequired`，讀取 `uBackTexture`（filter 區域下層已渲染畫素）的亮度，逐畫素在 ink / paper 中選對比更強的一色。filter 必須顯式設 `resolution: 'inherit'`——pixi 的 `Filter` 預設是硬編碼的 `1`，而 back texture 永遠跟隨渲染目標的 resolution，兩張紋理經 `nextPow2` 池化後邏輯尺寸不同，同一個 `vTextureCoord` 會採到偏移位置（偏移隨離原點距離線性增大），表現為文字成片反色錯誤、細 hatch 上尤其明顯。反過來說，**只要反色 filter 保持 `'inherit'`，外層 scene pass 的解析度怎麼變都不會錯位**：`'inherit'` 解析成「它正在渲染進去的那個 surface 的 resolution」，而 `uBackTexture` 也正是從同一個 surface 拷的，兩者永遠同一個值、同一個池化尺寸。所以紋理壓縮開關（見上一節）對反色是安全的；不安全的做法是給文字層的 filter 寫死一個 resolution，或者指望同一個數組裡混著不同 resolution 的 filter 各跑各的（pixi 會取最小值）。filter 只挂在 textLayer 上（bounds 越小複製越少），疊影副本必須放在**被 filter 的那一層裡面**，不能放在它下面——放下面它就成了 filter 要讀的底色，每個字會對著自己的重影反色、沿筆畫碎成硬斑塊；放在層內則重影和字被同一次判定統一上色，讀作套版偏移的第二次印刷。換句話說 filter 之下的層裡不能出現任何字形狀的東西（裝飾大字是例外，它就是要讓歌詞跨過它翻色）；Tempera 沒有 halo 泛光層——screen 混合的輝光會把字洗白，而且無論放在字上還是字下都會變成 filter 要讀的底色；current-glyph 不畫任何襯底塊（襯底會變成 filter 讀到的底色，結果就是一個純色方塊而不是對畫面的反應），改用極小的縮放起伏表示當前字；runtime 的 `app.init` 需要 `useBackBuffer: true`，否則 WebGL 下整個 filter 棧會被 skip（文字退化為靜態 ink 色）。**反色層之上不能停放任何「掛著但 disabled」的 filter**：pixi 複製 `uBackTexture` 時是按 filter 棧上*外層*那個 filter 的 bounds 取原點的，而 disabled 的 filter 仍然會被 push 成一條 skip 記錄，`_getPreviousFilterData` 又會把這條 skip 記錄返回回來（它的 `bounds` 還停在初始的 `Infinity`），於是複製原點塌成 (0,0)——每個字都對著畫面**左上角**那塊畫素反色，而不是自己底下的畫面。段落 scene 上的轉場模糊以前就是這麼停著的，只有開了後處理時外層才換成一條有效記錄，所以「不開後處理反色就讀錯紋理」。現在模糊只在真的模糊時才掛到 scene 容器上（`temperaSceneFilters.ts` 的 `setTemperaTransitionBlur`，不模糊時把 `container.filters` 置空陣列讓 pixi 摘掉整個 effect），不再用 `filter.enabled` 停放。反色有自己的開關 `textInversion`（**預設開**），不挂在 `postProcessEnabled` 下——後處理是一條使用者隨時會關掉的觀感開關（它現在預設開，但早先預設 false，掛上去等於整個效果對絕大多數使用者是死的），而反色是這個模式給文字上色的方式，兩者不能綁在一起。gradient 色彩模式**不會**自動關掉反色——ramp 是作為 tint 傳進同一個 filter 的（著色器照樣逐畫素判定 ink/paper，只換色相、保住判定出來的亮度）。反過來說，使用者手動關掉 `textInversion` 時**也不能把 filter 一起丟掉**：gradient 的文字顏色只存在於這個 filter 的 tint 裡，丟掉 filter 等於把整個色彩模式退回純 ink 文字。所以 `textInversion: false` + gradient 會退化成 **tint-only 形態**（`createTemperaDifferenceFilter` 的 `inversion: false`：不宣告 `blendRequired`、不讀底色、fragment 裡連 `uBackTexture` 都不宣告，只把 ramp 鋪上去——ramp 的四個色本來就保證與 paper 的亮度差 ≥88，所以離開反色也仍然可讀）；duo/mono 沒有 ramp，關掉反色就是普通 ink 文字，這時才真的不掛 filter。兩處文字都走 `temperaSceneBuilder.ts` 的 `createTemperaTextFilter`（shot 的 textLayer 和片尾卡標題），不要各自判斷。`temperaPalette.ts` 的 `ensureInkContrast` 保證 ink 與 paper 的亮度差 ≥96，否則（主題把淺色 primary 配淺色背景時）反色只是在兩個幾乎相同的淺色之間二選一。

## 片尾卡

片尾卡**必須用和 shot 完全相同的繪圖語彙**，否則它會讀成一張貼在歌尾的獨立標題屏：tone1 滿出血底 + 沿 tone 階梯遞進的實心塊（tone2→tone3→tone4，最亮的壓在最上，標題才有真正的邊界可跨）+ 與 split 系一致的硬墨縫（`palette.ink` 2.4px / 0.8）+ 一道網點 hatch + 每個 shot 都帶的那兩層共享裝飾（滿出血 crossing lines、角落 motif）；漸變模式下它也走同一條四色 ramp。塊本身是**圓心全部落在畫外的部分圓盤**，各自從自己那側掃進來、圓弧在畫面中央交叉，標題因此同時橫跨兩三條明暗邊界，**同樣掛 difference filter**，一個詞內部會被切成兩色。卡片不是靜幀——各元素錯峰淡入滑入後沿各自內推方向持續緩慢推移（`1 - e^(-t/7)` 漸近，永遠在動且不會跑飛），標題本身固定不動，靠底下形狀的移動讓反色不斷重新切割。它以自身原點為中心繪製，所以 `creditsContainer.pivot` 必須保持 (0,0)——再給一個視口 pivot 會把整張卡挪到畫面左上角、切掉一半。

## 畫布圖片池

使用者可以往畫布上放自己的圖片（立繪/logo/紋理），它們構成一個**圖片池**：每個 shot 由 seed 隨機取一張（`resolveTemperaShotImage`，相鄰 shot 不重複，`layerImageFrequency` 控制出現頻率），位置由橫縱兩個軸的**對齊傾向**加 seed 抖動算出（`resolveTemperaImagePlacement`）。文件走 `visualizerImageAsset` 存進 IndexedDB，tuning 只保留 id、對齊、大小和不透明度；預覽縮圖與渲染原圖分開載入。編輯集中在 `TemperaImageLayerDialog` 的 draft 中，關窗時一次性提交。整組圖片通過 `src/services/temperaImageArchive.ts` 匯入匯出 zip：`meta.json`、僅含 `layerImages` 的 `pool.json`，以及按 MIME 新增明確副檔名的 `images/<id>.<ext>`。匯入會校驗並鉗制 placement，逐張寫入失敗或取消時回滾本次已寫 blob；替換模式只把舊 id 記入待刪除集合，直到新 draft 正式提交才刪除舊檔案。新增和匯入期間禁止內層關閉；若外層設定頁按 Esc 解除安裝，則 AbortSignal 會取消流程並回滾，不能破壞 live tuning。底部只有“新增圖片”“匯入備份”“匯出備份”三個檔案操作；“匯入備份”在原地選單中選擇“追加到當前圖片池”或“替換當前圖片池”，拖入 zip 預設追加。壓縮與解壓使用 fflate 非同步入口，結果通過 toast 彙報。

**OBS 源由本地伺服器以 `127.0.0.1:PORT` 提供，與主視窗不同源，讀不到那個 IndexedDB**——所以圖片池和 monet 背景/portrait、cappella 表情包一樣，由 `useObsBrowserSourcePublisher` 解析成 data URL 隨 SSE config 一起下發（`ObsBrowserSourceConfig.temperaLayerImageAssets`）；收到內聯資源時 `VisualizerTempera` 完全不查儲存。層次是全域性設定：`back` 排在**反色 filter 之下**，立繪於是和色塊一樣會把歌詞切開；`front` 壓在歌詞之上。紋理在 runtime 建立時一次性建好、由所有段落 scene 共用（scene 會隨播放不斷重建，逐 scene 載入會抖）；**不能用 `Assets.load`**——它按 URL 字尾選 parser，而 blob URL 沒有後綴，會直接拒絕載入。改為把 Blob 交給 runtime 自己 `createImageBitmap`（SVG 回落到 `Image` 元素）再 `Texture.from`，順帶連 object URL 的生命周期都不用管了。

## 渲染解析度與紋理池

`textureResolution`（預設 1.5）不是直接交給 pixi 的，先過 `../pixi/pixiTextureBudget.ts` 的 `snapResolutionToTexturePool`。原因是 pixi 的 `TexturePool.getOptimalTexture` 把每個 render target 逐軸向上取整到 2 的冪（`nextPow2(ceil(frame * resolution - 1e-6))`）並按這對尺寸做池 key，**一個 pass 是按「檔位」計費而不是按畫幅計費的**：781x850 的視口在 1.5x 下光柵化成 1172x1275，落進 2048x2048 的檔，16MB 的紋理裡 71% 從來沒畫過東西。Tempera 同時掛著若干這樣的全屏 pass，加上反色 filter 的 backdrop 複製，浪費是成倍的。

代价因此是**階梯式而不是線性的**，這一點最容易估錯：Intel 核顯實測，視窗從 640x640 放大到 700x700（面積 +18%）會把常駐 GEM 從 628MB 抬到 822MB（+31%），只因為 1.5x700 越過了 1024，所有池化目標同時在兩個軸上翻倍——畫面本身沒有任何變化配得上這個漲幅。

所以吸附**只讓出能換到更小檔位的那部分解析度**，而不是全域性調低（全域性調低哪兒都變糊，還是會落在原來那一檔）。同一個 781x850 視口上它返回 1.2047 而不是 1.5：糊 20%，但池化目標從 2048x2048 降到 1024x1024（四分之一的視訊記憶體），畫幅對紋理的填充率從 29% 升到 92%——**每位元組換到的清晰度是升的**。實測 tempera 在該視口下 GEM 978 -> 689MB（-30%），且 640/700 兩檔之間的跳變消失。

三條約束：

- 吸附**每軸只考慮降一檔**，且只接受落在 `TEXTURE_POOL_MAX_RESOLUTION_DROP`（25%）以內的候選。邊界太遠的視口（2000x1200 在 1.5x 下要降到 1.024，砍 32%）保持原樣——那種情況下多付一個檔位比把整幅畫糊掉三分之一劃算。
- 吸附值**隨視口變化**，不只隨設定變化，所以 `resizeToHost` 每次都要重算並跟著 `renderer.resize(w, h, resolution)` 一起下發；`setTuning` 比的也是吸附後的值，兩個相鄰滑塊位置共用一個檔位時不該白白重建 surface。
- runtime 里那些**寫死數值的 filter pass 一律從吸附後的 `renderResolution` 派生，不能讀 `tuning.textureResolution`**（`resolveTemperaPassResolution` / `resolveTemperaTransitionBlurResolution` 的第二個引數就是它）。讀設定的話，pass 會去要一個比它實際落地的 surface 更大的檔位，正好是吸附想消掉的那部分浪費。

吸附出來的畫面與「使用者手動把滑塊撥到同一個值」**逐像素一致**（實測最大差 1/255），所以它不是一种新的渲染模式；`requiresSceneRebuild` 早就把 `textureResolution` 當作改變 scene 內容的欄位，構圖隨解析度輕微重排是這個模式一直以來的行為。

## tuning 的下發與重建

tuning 變化通過 `runtime.setTuning()` **就地下發**，不重建 runtime：滑塊拖動時每次 pointermove 都會產出新 tuning，而重建意味着重新初始化 WebGL、重新解碼所有圖片、重新測量所有行。只有真正改變 scene *內容* 的欄位（色彩模式、顯示開關、後處理、圖片增刪或層次變化）才清空 scene 快取；cameraIntensity/glyphMotion 每幀現讀，墨染奧行的 depthPan/glyphDepth 也是；depthOfField 一半現讀（視差幅度）、一半烘焙在 scene 裡（模糊），所以它不進 `requiresSceneRebuild`，而是滑塊停住 250ms 后重建一次 scene（`scheduleDepthBlurRebake`），拖動過程中只有視差跟手；圖片的位置/大小/旋轉/透明度直接重設到已有 sprite 上（開著景深時，只有大小、翻轉變了才重新烘焙那張圖的模糊，見下面「墨染奧行」）。圖片 blob 的載入按 **id 集合**（字符串 key）而不是陣列引用觸發，否則拖一次滑塊就會把 IndexedDB 全讀一遍。

## 墨染奧行（智慧動感模式）

凝彩的動感效果（`entry.tsx` 的 `beatEffects`，id `tempera.inkFlash`，讀 htdemucs 的鼓點）。一個開關管兩件事，關著時凝彩和沒有這個效果時一樣：

- **墨**（`temperaInkFlash.ts`）：紙面平時一層淺灰水漬，底鼓、軍鼓打下時漫過一片凝彩強調色的墨漬、水漬同時退掉，約 0.4 秒淡回。一張全屏 mesh、一個 GLSL ES 3.0 pass 畫水漬和前後兩次墨漬；每幀只由當前時間之前最近的鼓點決定，不累積狀態，拖進度條、暫停後畫面一致。只在 WebGL2 下開；靜態模式、這首歌還沒有鼓點時整層隱藏。四張噪聲紋理每個程序生成一次，在效果開啟後用 `requestIdleCallback` 分批生成，不佔幀迴圈，齊之前墨不顯示。
- **景深與運鏡**（`temperaDepth.ts`，逐幀部分在 `temperaShotFrame.ts`）：水印和背景圖片在後、略虛、走得慢；前景圖片在前、更虛、走得快；歌詞層不模糊也不跟著視差動（反色濾鏡要讀它下面的畫素）。模糊在建 scene 時按一半渲染解析度烘焙成圖（`createTemperaBlurBaker`），之後只平移這張圖；圖片的烘焙只在大小、翻轉或半徑變了時重做（`temperaImageLayer.ts` 的 bake key）。每個 shot 沿上下左右之一移鏡頭；字號即遠近：大字在前、領先鏡頭，小字在後、落後並變淡，位移有上限，不會被帶出畫面。
- 三個強度 tuning：`depthOfField`（景深：模糊半徑和視差，模糊部分停手 250ms 后重建 scene）、`depthPan`（移鏡頭）、`glyphDepth`（歌詞遠近）。開關切換時執行時重建 scene（模糊是烘焙的），鏡頭和字的遠近在 0.6 秒內緩入緩出（`depthMix`）。

## 音訊

Tempera 渲染層不消費音訊（`audioPower`/`audioBands` 只傳給共享背景層）；「墨染奧行」讀的是鼓點，見上一節。
