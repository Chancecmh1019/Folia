## 工作原理

跨站請求偽造 (CSRF), 偽造請求頭 , 呼叫官方 API

## 功能特性

1. [`登入`](#登入)
2. [`重新整理登入`](#重新整理登入)
3. [`傳送驗證碼`](#傳送驗證碼)
4. [`dfid 取得`](#dfid-取得)
5. [`取得使用者額外資訊`](#取得使用者額外資訊)
6. [`取得使用者 vip 信息`](#取得使用者-vip-信息)
7. [`取得使用者歌單`](#取得使用者歌單)
8. [`取得使用者雲盤`](#取得使用者雲盤)
9. [`取得使用者雲盤音樂 URL`](#取得使用者雲盤音樂-url)
10. [`取得使用者收藏的影片`](#取得使用者收藏的影片)
11. [`取得使用者喜歡的影片`](#取得使用者喜歡的影片)
12. [`取得使用者關注歌手`](#取得使用者關注歌手)
13. [`取得使用者聽歌歷史排行`](#取得使用者聽歌歷史排行)
14. [`取得使用者最近聽歌歷史`](#取得使用者最近聽歌歷史)
15. [`取得繼續播放資訊（對應手機版首頁顯示繼續播放入口）`](#取得繼續播放資訊（對應手機版首頁顯示繼續播放入口）)
16. [`收藏歌單/新建歌單`](#收藏歌單新建歌單)
17. [`取消收藏歌單/刪除歌單`](#取消收藏歌單刪除歌單)
18. [`對歌單新增歌曲`](#對歌單新增歌曲)
19. [`對歌單刪除歌曲`](#對歌單刪除歌曲)
20. [`新碟上架`](#新碟上架)
21. [`專輯資訊`](#專輯資訊)
22. [`專輯詳情`](#專輯詳情)
23. [`專輯音樂列表`](#專輯音樂列表)
24. [`取得音樂 URL`](#取得音樂)
25. [`取得音樂 URL（新版）`](#取得音樂-url新版)
26. [`取得歌曲高潮部分`](#取得歌曲高潮部分)
27. [`搜索`](#搜索)
28. [`預設搜尋關鍵詞`](#預設搜尋關鍵詞)
29. [`綜合搜尋`](#綜合搜尋)
30. [`熱搜列表`](#熱搜列表)
31. [`搜尋建議`](#搜尋建議)
32. [`歌詞搜尋`](#歌詞搜尋)
33. [`取得歌詞`](#取得歌詞)
34. [`歌單分類`](#歌單分類)
35. [`歌單`](#歌單)
36. [`主題歌單`](#主題歌單)
37. [`音效歌單`](#音效歌單)
38. [`取得歌單詳情`](#取得歌單詳情)
39. [`取得歌單所有歌曲`](#取得歌單所有歌曲)
40. [`取得歌單所有歌曲（新版）`](#取得歌單所有歌曲新版)
41. [`相似歌單`](#相似歌單)
42. [`取得主題歌單所有歌曲`](#取得主題歌單所有歌曲)
43. [`取得主題音樂`](#取得主題音樂)
44. [`取得主題音樂詳情`](#取得主題音樂詳情)
45. [`歌曲推荐`](#歌曲推荐)
46. [`取得歌手和專輯圖片`](#取得歌手和專輯圖片)
47. [`取得歌手圖片`](#取得歌手圖片)
48. [`取得音樂相關資訊`](#取得音樂相關資訊)
49. [`取得更多音樂版本`](#取得更多音樂版本)
50. [`取得音樂伴奏資訊`](#取得音樂伴奏資訊)
51. [`取得音樂k歌數量`](#取得音樂-k-歌數量)
52. [`取得音樂詳情`](#取得音樂詳情)
53. [`取得音樂專輯/歌手信息`](#取得音樂專輯/歌手信息)
54. [`私人 FM(對應手機和 pc 端的猜您喜歡)`](#私人-fm對應手機和-pc-端的猜您喜歡)
55. [`banner`](#banner)
56. [`樂庫 banner`](#樂庫-banner)
57. [`樂庫電臺`](#樂庫電臺)
58. [`樂庫`](#樂庫)
59. [`電臺 - 推荐`](#電臺-推荐)
60. [`電臺`](#電臺)
61. [`電臺 - 圖片`](#電臺-圖片)
62. [`電臺 - 音樂列表`](#電臺-音樂列表)
63. [`編輯精選`](#編輯精選)
64. [`編輯精選資料`](#編輯精選資料)
65. [`編輯精選歌單`](#編輯精選歌單)
66. [`編輯精選專區`](#編輯精選專區)
67. [`編輯精選專區詳情`](#編輯精選專區詳情)
68. [`領取 VIP（需要登陸，該介面為測試介面，僅限概念版使用）`](#領取-vip需要登陸該介面為測試介面僅限概念版使用)
69. [`領取一天 VIP（需要登陸，該介面為測試介面，僅限概念版使用）`](#領取一天-vip需要登陸該介面為測試介面僅限概念版使用)
70. [`取得當月已領取 VIP 天數（需要登陸，該介面為測試介面，僅限概念版使用）`](#取得當月已領取-vip-天數需要登陸該介面為測試介面僅限概念版使用)
71. [`取得已領取 VIP 狀態（需要登陸，該介面為測試介面，僅限概念版使用）`](#取得已領取-vip-狀態需要登陸該介面為測試介面僅限概念版使用)
72. [`取得歌手列表`](#取得歌手列表)
73. [`取得歌手詳情`](#取得歌手詳情)
74. [`取得歌手專輯`](#取得歌手專輯)
75. [`取得歌手單曲`](#取得歌手單曲)
76. [`取得歌手 MV`](#取得歌手-MV)
77. [`關注歌手`](#關注歌手)
78. [`取消關注歌手`](#取消關注歌手)
79. [`取得關注歌手新歌`](#取得關注歌手新歌)
80. [`取得影片 url`](#取得影片-ur)
81. [`取得歌曲 MV`](#取得歌曲-MV)
82. [`取得影片相關資訊`](#取得影片相關資訊)
83. [`取得影片詳情`](#取得影片詳情)
84. [`新歌速遞`](#新歌速遞)
85. [`場景音樂列表`](#場景音樂列表)
86. [`場景音樂詳情`](#場景音樂詳情)
87. [`取得場景音樂討論區`](#取得場景音樂討論區)
88. [`取得場景音樂模組 Tag`](#取得場景音樂模組)
89. [`取得場景音樂歌單列表`](#取得場景音樂歌單列表)
90. [`取得場景音樂影片列表`](#取得場景音樂影片列表)
91. [`取得場景音樂音樂列表`](#取得場景音樂音樂列表)
92. [`每日推荐`](#每日推荐)
93. [`歷史推薦`](#歷史推薦)
94. [`風格推薦`](#風格推薦)
95. [`排行列表`](#排行列表)
96. [`排行榜推荐列表`](#排行榜推荐列表)
97. [`排行榜往期列表`](#排行榜往期列表)
98. [`排行榜信息`](#排行榜信息)
99. [`排行榜歌曲列表`](#排行榜歌曲列表)
100. [`歌曲收藏數`](#歌曲收藏數)
101. [`歌曲評論數`](#歌曲評論數)
102. [`歌曲評論`](#歌曲評論)
103. [`歌曲評論-根據分類返回`](#歌曲評論-根據分類返回)
104. [`歌曲評論-根據熱詞返回`](#歌曲評論-根據熱詞返回)
105. [`樓層評論`](#樓層評論)
106. [`歌單評論`](#歌單評論)
107. [`專輯評論`](#專輯評論)
108. [`提交聽歌歷史`](#提交聽歌歷史)
109. [`取得伺服器時間`](#取得伺服器時間)
110. [`刷刷`](#刷刷)
111. [`AI 推荐`](#ai-推荐)
112. [`曲譜 - 取得歌曲曲譜`](#曲譜---取得歌曲曲譜)
113. [`曲譜 - 曲譜排行榜`](#曲譜---曲譜排行榜)
114. [`曲譜 - 曲譜詳情`](#曲譜---曲譜詳情)
115. [`曲譜 - 曲譜廣場`](#曲譜---曲譜廣場)
116. [`曲譜 - 曲譜標籤`](#曲譜---曲譜標籤)
117. [`頻道 - 取得使用者所有頻道`](#頻道-取得使用者所有頻道)
118. [`頻道 - 詳情`](#頻道---詳情)
119. [`頻道 - 頻道安利`](#頻道-頻道安利)
120. [`頻道 - 相似頻道`](#頻道-相似頻道)
121. [`頻道 - 訂閱`](#頻道-訂閱)
122. [`頻道 - 音樂故事`](#頻道-音樂故事)
123. [`頻道 - 音樂故事詳情`](#頻道-音樂故事詳情)
124. [`動態 - 最常訪問`](#動態-最常訪問)
125. [`取得使用者公開的音樂`](#取得使用者公開的音樂)
126. [`聽書 - 每日推荐`](#聽書-每日推荐)
127. [`聽書 - 排行榜推荐`](#聽書-排行榜推荐)
128. [`聽書 - VIP 推荐`](#聽書-vip-推荐)
129. [`聽書 - 每周推荐`](#聽書-每周推荐)
130. [`聽書 - 專輯詳情`](#聽書-專輯詳情)
131. [`聽書 - 專輯音樂列表`](#聽書-專輯音樂列表)
132. [`歌曲詳情 - 歌曲成績單`](#歌曲詳情-歌曲成績單)
133. [`歌曲詳情 - 歌曲成績單詳情`](#歌曲詳情---歌曲成績單詳情)
134. [`聽歌識曲`](#聽歌識曲)

### 安裝

```shell
$ git clone git@github.com:MakcRe/KuGouMusicApi.git
$ cd KuGouMusicApi
$ npm install
```

### 使用介面為概念版

```
$ 複製 .env.example 為 .env，並且把裡面的 `platform=''` 改為 `platform=lite`
$ 注意不同版本的平台的 token 是不通用的。
```

### 執行

```shell
$ npm run dev
```

伺服器啟動預設埠為 3000, 若不想使用 3000 連接埠 , 可使用以下命令 : Mac/Linux

```shell
$ PORT=4000 npm run dev
```

windows 下使用 git-bash 或者 cmder 等終端執行以下命令 :

```shell
$ set PORT=4000 && npm run dev
```

windows 下使用 PowerShell 終端執行一下命令 :

```shell
$ $Env:PORT=4000; npm run dev
```

伺服器啟動預設 host 為 localhost,如果需要更改, 可使用以下命令 : Mac/Linux

```shell
$ HOST=127.0.0.1 npm run dev
```

windows 下使用 git-bash 或者 cmder 等終端執行以下命令 :

```shell
$ set HOST=127.0.0.1 && npm run dev
```



## 介面文件

### 呼叫前須知

!> 本專案不提供線上 demo，請不要輕易信任使用他人提供的公開服務，以免發生安全問題,洩露自己的帳號和密碼

!> 為使用方便,降低門檻, 文件示例介面直接使用了 GET 請求,本專案同時支援 GET/POST 請按實際需求使用 (POST 請求 url 必須新增時間戳,使每次請求 url 不一樣,
不然請求會被快取)

!> 由於介面做了快取處理 ( 快取 2 分鐘,), 相同的 url 會在兩分鐘內只向酷狗伺服器發一次請求 , 如果遇到不需要緩 存結果的介面 , 可在請求 url 後面加一個時間
戳引數使 url 不同 , 例子 : /personal/fm?timestamp=1691256061923 (請按自己需求改造快取中介軟體(app.js)，原始碼不復雜) 該快取機制來源
于[Binaryify/NeteaseCloudMusicApi](https://github.com/Binaryify/NeteaseCloudMusicApi)

!> 不要頻繁調登入介面,不然可能會被風控,登入狀態還存在就不要重複調登入介面

!> 如果是跨域請求 , 請在所有請求帶上 xhrFields: { withCredentials: true } (axios 為 withCredentials: true, Fetch API 為 fetch(url, { credentials:
'include' })), 或直接手動傳入 cookie。

!> 本專案僅供學習使用,請尊重版權，請勿利用此專案從事商業行為或進行破壞版權行為

!> 文件可能會有快取 , 如果文件版本和 github 上的版本不一致,請清除快取再檢視



### 登入

說明：登入有五個介面使用 `encodeURIComponent`對密碼編碼或者使用 `POST`請求，避免某些特殊字元無法解析,如#(#在 url 中會被識別為 hash,而不是 query)

不要頻繁調登入介面,不然可能會被風控,登入狀態還存在就不要重複調登入介面, **不同版本的 token 是不通用的**

#### 1.手機登入

**必選引數：**

`mobile`: 手機號碼

`code`: 驗證碼，使用 [`/captcha/sent`](#傳送驗證碼)介面傳入手機號取得驗證碼,呼叫此介面傳入驗證碼,可使用驗證碼登入

**可選引數**

`userid`: 使用者 id,當使用者存在多個帳戶是時，必須加上需要登入的使用者 id

**接口地址：** `/login/cellphone`

**呼叫例子：** `/login/cellphone?mobile=xxx&code=xxx`

#### 2. 使用者名稱登入(該登入可能需要驗證，不推薦使用)

**必選引數：**

`username`: 使用者名稱

`password`: 密碼

**接口地址：** `/login`

**呼叫例子：** `/login?username=xxx&password=yyy`

#### 3. 開放介面登入(目前僅支援微信登入)

說明: 該介面為第三方平臺登入，目前僅支援微信登入

**必選引數：**

`code`: 由微信掃碼成功後生成

**接口地址：** `/login/openplat`

**呼叫例子：** `/login/openplat?code=xxx`

#### 4. 二維碼登入

說明: 二維碼登入涉及到 3 個介面,呼叫務必帶上時間戳,防止快取

##### 1.二維碼 key 生成接口

說明: 呼叫此介面可生成一個 key

**接口地址：** `/login/qr/key`

##### 2.二維碼生成介面

說明: 呼叫此介面傳入上一個介面生成的 key 可生成二維碼圖片的 base64 和二維碼資訊,可使用 base64 展示圖片,或者使用二維碼資訊內容自行使用第三方二維碼生成
庫渲染二維碼

**必選引數：**

`key`: ,由第一個介面生成

**可選引數：**

`qrimg`: 傳入後會額外返回二維碼圖片 base64 編碼

**接口地址：** `/login/qr/create`

**呼叫例子：** `/login/qr/create?key=xxx`

##### 2.二維碼檢測掃碼狀態介面

說明: 輪詢此介面可取得二維碼掃碼狀態,0 為二維碼過期，1 為等待掃碼，2 為待確認，4 為授權登入成功（4 狀態碼下會返回 token）

**必選引數：**

`key`: ,由第一個介面生成

**接口地址：** `/login/qr/check`

**呼叫例子：** `/login/qr/check?key=xxx`

#### 5. 微信登入

說明：微信登入涉及到 2 個介面,呼叫務必帶上時間戳,防止快取

##### 1. 二維碼生成介面

說明：呼叫此介面可生成微信的 uuid, 包括二維碼 Bae64 和 二維碼掃描連結, 注: 該介面請求的介面過多, 會出現返回較慢的情況

**接口地址：** `/login/wx/create`

**呼叫例子：** `/login/wx/create`

##### 2.二維碼檢測掃碼狀態介面

說明：輪詢此介面可取得二維碼掃碼狀態, 408 為等待掃描，404 為已經掃描，403 為拒絕登入，405 為登入成功，402 為已過期(405 狀態下登陸完成口會返回 wx_code,
用於開放登陸 [`/login/openplat`](#_3-開放介面登入目前僅支援微信登入)), 注：該介面有一定延時，不可訪問是可以直接到
https://long.open.weixin.qq.com/connect/l/qrconnect?f=json&uuid=xxx 該介面直接請求

**必選引數：**

`uuid`: 由第一個介面生成

**可選引數：**

`timestamp`: 建議傳遞，否則由於快取會導致延遲

**接口地址：** `/login/wx/check`

**呼叫例子：** `/login/wx/check?timestamp=1691256061923&uuid=xxxxxxxxx`

### 重新整理登入

說明 : 呼叫此介面，可重新整理登入狀態，可以延長 `token` 過期時間

**可選引數：**

`token`: 登入後取得的 token

`userid`: 使用者 id

**接口地址：** `/login/token`

**呼叫例子：** `/login/token` `/login/token?token=xxx&userid=xxx`

### 傳送驗證碼

說明: 呼叫此介面 ,傳入手機號碼, 可傳送驗證碼

**必選引數：**

`mobile`: 手機號碼

**接口地址：** `/captcha/sent`

**呼叫例子：** `/captcha/sent?mobile=xxx`

### dfid 取得

**接口地址：** `/register/dev`

**呼叫例子：** `/register/dev`

### 取得使用者額外資訊

說明：登陸後呼叫此介面，可以取得使用者額外資訊

**接口地址：** `/user/detail`

### 取得使用者 vip 信息

說明：登陸後呼叫此介面，可以取得使用者 vip 信息

**接口地址：** `/user/vip/detail`

### 取得使用者歌單

說明：登入後呼叫此介面，可以取得使用者的所有建立以及收藏的歌單

**可選引數：**

`page`：頁數

`pagesize `: 每頁頁數, 預設為 30

**接口地址：** `/user/playlist`

**呼叫例子：** `/user/playlist`

### 取得使用者關注歌手

說明：登入後呼叫此介面，可以取得使用者的所有關注的歌手/使用者

**接口地址：** `/user/follow`

**呼叫例子：** `/user/follow`

### 取得關注歌手訊息

說明：登入後呼叫此介面，可以關注的歌手/使用者訊息

`id`: 需要取得歌手/使用者訊息的 userid

`pagesize `: 每頁頁數, 預設為 30

**接口地址：** `/user/follow/message`

**呼叫例子：** `/user/follow/message`

### 取得使用者雲盤

說明：登入後呼叫此介面可以取得使用者上傳到雲盤的音樂（需要登入）

**可選引數**

`page `: 頁數

`pagesize `: 每頁頁數, 預設為 30

**接口地址：** `/user/cloud`

**呼叫例子：** `/user/cloud`

### 取得使用者雲盤音樂 URL

說明：登入後呼叫此介面可以取得使用者上傳到雲盤的音樂 URL，部分可以直接用 `/song/url` 直接取得 URL（需要登入，目前取得到的檔案大小都約為 10M 左右）

**必選引數：**

`hash`: 音樂 hash

**可選引數：**

`album_id`: 專輯 id

`name`: 雲盤音樂名稱

`album_audio_id`：專輯音訊 id

**接口地址：** `/user/cloud/url`

**呼叫例子：** `/user/cloud/url`

### 取得使用者收藏的影片

說明：登入後呼叫此介面可以取得使用者收藏的影片（需要登入）

**可選引數**

`page `: 頁數

`pagesize `: 每頁頁數, 預設為 30

**接口地址：** `/user/video/collect`

**呼叫例子：** `/user/video/collect`

### 取得使用者喜歡的影片

說明：登入後呼叫此介面可以取得使用者喜歡的影片（需要登入）

**可選引數**

`pagesize `: 每頁頁數, 預設為 30

**接口地址：** `/user/video/love`

**呼叫例子：** `/user/video/love`

### 取得使用者聽歌歷史排行

說明：登入後呼叫此介面，可以取得使用者聽歌歷史排行

**可選引數：**

`type`：0 為取得最近一週前 120 首歌曲，1：取得全部累計前 120 首歌曲

**接口地址：** `/user/listen`

**呼叫例子：** `/user/listen`

### 取得使用者最近聽歌歷史

說明：登入後呼叫此介面，可以近期的聽歌歷史記錄(需要登陸)

**可選引數：**

`bp`: 可以更加上一次返回值傳入

**接口地址：** `/user/history`

**呼叫例子：** `/user/history`

### 取得繼續播放資訊（對應手機版首頁顯示繼續播放入口）

說明：登入後呼叫此介面，可以最後裝置播放資訊(需要登陸)

**可選引數：**

`pagesize`: 每頁頁數, 預設為 30

**接口地址：** `/lastest/songs/listen`

**呼叫例子：** `/lastest/songs/listen`

### 收藏歌單/新建歌單

說明 : 呼叫此介面, 可收藏歌單/新建歌單( 需要登入 ), 收藏成功後建議使用 [`/playlist/tracks/add`](#對歌單新增歌曲) 把原歌單下的歌曲新增到新的歌單

**必選引數：**

name: 歌單名稱

list_create_userid: 歌單 list_create_userid

list_create_listid: 歌單 list_create_listid

**可選引數**

`is_pri`: 是否設為隱私，0：公開，1：隱私，僅支援建立歌單時傳入

`type`: 1：為收藏歌單，0：建立歌單, 預設為 0

`list_create_gid`：歌單 list_create_gid

**接口地址：** `/playlist/add`

**呼叫例子：** `/playlist/add?source=1&name=音樂一響%20純愛登場.&list_create_userid=1782943844&list_create_listid=87`

### 取消收藏歌單/刪除歌單

說明 : 呼叫此介面 , 取消收藏歌單( 需要登入 )

**必選引數：**

listid: 使用者歌單 listid

**接口地址：** `/playlist/del`

**接口地址：** `/playlist/del?listid=xxx`

### 對歌單新增歌曲

說明 : 呼叫此介面 , 可以新增歌曲到歌單 ( 需要登入 )

**必選引數：**

listid: 使用者歌單 listid

data: 歌曲資料, 格式為 歌曲名稱|歌曲 hash|專輯 id|(mixsongid/album_audio_id)，最少需要 歌曲名稱以及歌曲 hash(若返回錯誤則需要全部引數)， 支援多個，每
個以逗號分隔

**接口地址：** `/playlist/tracks/add`

**呼叫例子：** `/playlist/tracks/add?listid=1&data=我們應該算愛過吧|8E10D8825DDE03BCABBDE13E5A4150D2`
`/playlist/tracks/add?listid=1&data=我們應該算愛過吧|8E10D8825DDE03BCABBDE13E5A4150D2|67026620|477417208`
`/playlist/tracks/add?listid=1&data=我們應該算愛過吧|8E10D8825DDE03BCABBDE13E5A4150D2,我們應該算愛過吧|5015FC3FAB5B0C245556A1CC3C4DE355`

### 對歌單刪除歌曲

說明 : 呼叫此介面 , 可以刪除歌單某首歌曲 ( 需要登入 )

**必選引數：**

listid: 使用者歌單 listid

fileids: 歌單中歌曲的 fileid，可多個,用逗號隔開

**接口地址：** `/playlist/tracks/del`

**呼叫例子：** `/playlist/tracks/del?listid=1&fileids=xx` `/playlist/tracks/del?listid=1&fileids=xx,xx`

### 新碟上架

說明: 呼叫此介面 , 可取得新碟上架列表, 如需要專輯詳細資訊需要呼叫[`album/detail`](#專輯詳情), 如需要取得專輯音樂列表需調
用[`album/songs`](#專輯音樂列表)

**可選引數：**

`type `: 1：華語；2：歐美；3：日本；4：韓國；推薦為空，預設為空

`page `: 頁數

`pagesize `: 每頁頁數, 預設為 30

**接口地址：** `/top/album`

**呼叫例子：** `/top/album`

### 專輯資訊

說明: 呼叫此介面 ,傳入專輯 id 可取得專輯相關資訊

**必選引數：**

`album_id`: 專輯 id,可以傳多個，以逗號分割

**可選引數：**

`fields`: 需要返回的資訊，可以傳多個，以逗號分割，支援的值有 `trans_param` `special_tag` `authors` `album_name` `publish_date` `cover` `intro`
`publish_company` `type` `album_id` `language_id` `is_publish` `heat` `grade` `quality` `exclusive` `grade_count` `author_name` `sizable_cover`
`language` `category`

**接口地址：** `/album`

**呼叫例子：** `/album?album_id=xxx`, `/album?album_id=xxx,xxx`, `/album?album_id=xxx&fields=language,authors`

### 專輯詳情

說明: 呼叫此介面 ,傳入專輯 id 可取得專輯詳情

**必選引數：**

`id`: 專輯 id

**接口地址：** `/album/detail`

**呼叫例子：** `/album/detail?id=10729818`

### 專輯音樂列表

說明: 呼叫此介面 ,傳入專輯 id 可取得專輯音樂列表

**必選引數：**

`id`: 專輯 id

**可選引數：**

`page `: 頁數

`pagesize `: 每頁頁數, 預設為 30

**接口地址：** `/album/songs`

**呼叫例子：** `/album/songs?id=10729818`

### 取得音樂 URL

說明: 呼叫此介面, 傳入的音樂 hash, 可以取得對應的音樂的 url, 未登入狀態或者非會員可能會返回為空。

⚠️ 注意：因介面問題，目前取得 url 介面資料需要先呼叫 `/register/dev` 介面取得 dfid，否則會提示 `本次請求需要驗證`

**必選引數：**

`hash`: 音樂 hash

**可選引數：**

`album_id`: 專輯 id

`free_part`: 是否返回試聽部分（僅部分歌曲）

`album_audio_id`：專輯音訊 id

`quality`：取得不同音質的 url

**quality 支援的引數**

`piano`：對應手機端魔法音樂 鋼琴，僅部分音樂支援

`acappella`：對應手機端魔法音樂 人聲 伴奏，僅部分音樂支援，該模式下返回的音訊字尾為 mkv 格式，該文加存在 人聲 和 伴奏 兩個音軌

`subwoofer`：對應手機端魔法音樂 骨笛，僅部分音樂支援

`ancient`：對應手機端魔法音樂 尤克里裡，僅部分音樂支援

`surnay`：對應手機端魔法音樂 嗩吶，僅部分音樂支援

`dj`：對應手機端魔法音樂 DJ，僅部分音樂支援

`128`：返回 128 位元速率 mp3 格式

`320`：返回 320 位元速率 mp3 格式

`flac`：返回 flac 格式音訊

`high`：返回無損格式音訊

`viper_atmos`：蝰蛇全景聲，僅部分音樂支援

`viper_clear`：蝰蛇超清音質

`viper_tape`：蝰蛇母帶，僅部分音樂支援, 該音質需要轉碼，關於轉碼相關的技術還不會

`super`：返回 DSD 格式音訊，支援的音訊少的可伶

**接口地址：** `/song/url`

**呼叫例子：** `/song/url?hash=xxx`

### 取得音樂 URL（新版）

說明: 呼叫此介面, 傳入的音樂 hash, 可以取得對應的音樂的 url, 未登入狀態或者非會員可能會返回為空，該介面會一次性返回支援的音質的音訊 url, **但該介面存
在音訊加密（目前無法解碼），請謹慎使用**

⚠️ 注意：因介面問題，目前取得 url 介面資料需要先呼叫 `/register/dev` 介面取得 dfid，否則會提示 `本次請求需要驗證`

**必選引數：**

`hash`: 音樂 hash

**可選引數：**

`album_audio_id`：專輯音訊 id

`free_part`: 是否返回試聽部分（僅部分歌曲）

`album_audio_id`：專輯音訊 id

**接口地址：** `/song/url/new`

**呼叫例子：** `/song/url/new?hash=xxx`

### 取得歌曲高潮部分

說明: 呼叫此介面, 傳入的音樂 hash, 可以取得對應的音樂的高潮時間

**必選引數：**

`hash`: 音樂 hash, 可以傳多個，以逗號分割

**接口地址：** `/song/climax`

**呼叫例子：** `/song/climax?hash=xxx`

### 搜索

說明: 呼叫此介面 , 傳入搜尋關鍵詞可以搜尋該音樂 / mv / 歌單 / 歌詞 / 專輯 / 歌手

**必選引數：**

`keywords`: 關鍵詞

**可選引數：**

`page `: 頁數

`pagesize `: 每頁頁數, 預設為 30

`type`: 搜尋型別；預設為單曲，special：歌單，lyric：歌詞，song：單曲，album：專輯，author：歌手，mv：mv

⚠️ 注意：因介面問題，取得搜尋結果需要在 url 后添加`cookie`認證資訊或者`Set-cookie`，否則會返回 `error_code: 152`

⚠️ 注意：建議請求在所有搜尋介面時新增認證資訊防止呼叫失敗！

**接口地址：** `/search`

**呼叫例子：** `/search?keywords=海闊天空`（錯誤示例），`/search?keywords=周杰倫&cookie=token=xxxx;userid=xxxx;dfid=xxxx`（必須攜帶認證資訊）

### 預設搜尋關鍵詞

說明 : 呼叫此介面 , 可取得預設搜尋關鍵詞

**接口地址：** `/search/default`

### 綜合搜尋

說明: 呼叫此介面, 傳入搜尋關鍵詞可以獲得綜合搜尋，搜尋結果同時包含單曲 , 歌手 , 歌單等資訊

**必選引數：**

`keywords`: 關鍵詞

**可選引數：**

`page `: 頁數

`pagesize `: 每頁頁數, 預設為 30

**接口地址：** `/search/complex`

**呼叫例子：** `/search/complex?keywords=海闊天空`

### 熱搜列表

說明 : 呼叫此介面,可取得熱門搜尋列表

**接口地址：** `/search/hot`

**呼叫例子：** `/search/hot`

### 搜尋建議

說明 : 呼叫此介面 , 傳入搜尋關鍵詞可獲得搜尋建議 , 搜尋結果同時包含單曲 , 歌手 , 歌單資訊

**可選引數：**

`albumTipCount `: 專輯返回數量

`correctTipCount `: 目前未知，可能是歌單

`mvTipCount `: MV 返回數量

`musicTipCount `: 音樂返回數量

**接口地址：** `/search/suggest`

**呼叫例子：** `/search/suggest?keywords=海闊天空`

### 歌詞搜尋

說明: 呼叫此介面, 可以搜尋歌詞，該介面需配合 [`/lyric`](#取得歌詞) 使用。

**必選引數：**

`keywords`: 關鍵詞，與 hash 二選一

`hash`: 歌曲 hash，與 keyword 二選一

**可選引數：**

`album_audio_id`: 專輯音樂 id,

`duration`：歌曲時間

`man`: 是否返回多個歌詞，`yes`：返回多個， `no`：返回一個。 預設為`no`

**接口地址：** `/search/lyric`

**呼叫例子：** `/search/lyric?keywords=xxx` `/search/lyric?keywords=xxx&hash=xxx`

### 取得歌詞

說明 : 呼叫此介面，可以取得歌詞，呼叫該介面前則需要呼叫[`/search/lyric`](#歌詞搜尋) 取得完整引數

**必選引數：**

`id`: 歌詞 id, 可以從 [`/search/lyric`](#歌詞搜搜) 介面中取得

`accesskey`: 歌詞 accesskey, 可以從 [`/search/lyric`](#歌詞搜搜) 介面中取得

**可選引數：**

`fmt`: 歌詞型別，lrc 為普通歌詞，krc 為逐字歌詞

`decode`: 是否解碼，傳入該引數這返回解碼後的歌詞

**接口地址：** `/lyric`

**呼叫例子：** `/lyric?id=xxx&accesskey=xxx` `/lyric?id=xxx&accesskey=xxx&fmt=lrc` `/lyric?id=xxx&accesskey=xxx&decode=true`

### 歌單分類

說明 : 呼叫此介面,可取得歌單分類,包含 category 信息

**接口地址：** `/playlist/tags`

**呼叫例子：** `/playlist/tags`

### 歌單

說明 : 呼叫此介面 , 可取得歌單

**必選引數：**

`category_id`: tag，0：推荐，11292：HI-RES，其他可以從 [`/playlist/tags`](#歌單分類) 介面中取得（介面下的 `tag_id` 為 `category_id`的值）

**可選引數：**

`withsong`: 是否返回歌曲列表（不全），0：不返回，1：返回

`withtag`: 是否返回歌單分類，0：不返回，1：返回

**接口地址：** `/top/playlist`

**呼叫例子：** `/top/playlist?category_id=0`

### 主題歌單

說明 : 呼叫此介面 , 可取得主題歌單, 通過 [`/theme/playlist/track`](#取得主題歌單所有歌曲) 可以取得主題個單下的歌曲

**接口地址：** `/theme/playlist`

**呼叫例子：** `/theme/playlist`

### 音效歌單

說明 : 呼叫此介面 , 可取得音效歌單

**可選引數：**

`page `: 頁數

`pagesize `: 每頁頁數, 預設為 30

**接口地址：** `/playlist/effect`

**呼叫例子：** `/playlist/effect`

### 取得歌單詳情

說明: 呼叫此介面 , 可取得歌單詳細資訊

**必選引數：**

`ids`: 歌單中的 `global_collection_id`，可以傳多個，用逗號分隔

**接口地址：** `/playlist/detail`

**呼叫例子：** `/playlist/detail?ids=collection_3_1863870844_4_0` `/playlist/detail?ids=collection_3_1863870844_4_0,collection_3_2093906551_8_0`

### 取得歌單所有歌曲

說明 : 呼叫此介面，傳入對應的歌單 global_collection_id，即可獲得對應的所有歌曲

**必選引數：**

`id`: 歌單中的 `global_collection_id`

**可選引數：**

`page `: 頁數

`pagesize `: 每頁頁數, 預設為 30

**接口地址：** `/playlist/track/all`

**呼叫例子：** `/playlist/track/all?id=collection_3_1863870844_4_0`

### 取得歌單所有歌曲(新版)

說明 : 呼叫此介面，傳入對應的歌單 listid，即可獲得對應的所有歌曲, 目前該介面僅支援 使用者所建立及收藏的歌單

**必選引數：**

`lisdid`: 歌單中的 `listid`

**可選引數：**

`page `: 頁數

`pagesize `: 每頁頁數, 預設為 30

**接口地址：** `/playlist/track/all/new`

**呼叫例子：** `/playlist/track/all/new?listid=xxx`

### 相似歌單

說明 : 呼叫此介面，根據歌單 id 取得相似歌單

**必選引數：**

`ids`：歌單 global_collection_id，支援多個，每個以逗號分隔

**接口地址：** `/playlist/similar`

**呼叫例子：** `/playlist/similar?ids=collection_1_1341266283_964007_0`
`/playlist/similar?ids=collection_1_1341266283_964007_0,collection_3_1041185112_11_0`

### 取得主題歌單所有歌曲

**必選引數：**

`theme_id`: 主題歌單 id

**接口地址：** `/theme/playlist/track`

**呼叫例子：** `/theme/playlist/track?theme_id=18`

### 取得主題音樂

說明 : 呼叫此介面，可以取得主題音樂，呼叫 [`/theme/music/detail`](#) 可以取得主題音樂詳情

**接口地址：** `/theme/music`

**呼叫例子：** `/theme/music`

### 取得主題音樂詳情

說明 : 呼叫此介面，傳入對應的主題 id 可以取得主題音樂詳情.

**必選引數：**

`id`: 主題音樂 id

**接口地址：** `/theme/music/detail`

**呼叫例子：** `/theme/music/detail?id=1002`

### 歌曲推荐

說明 : 呼叫此介面，可以取得歌曲推薦.

**必選引數：**

`card_id`: 1：對應安卓 精選好歌隨心聽 || 私人專屬好歌，2：對應安卓 經典懷舊金曲，3：對應安卓 熱門好歌精選，4：對應安卓 小眾寶藏佳作，5：未知，6：對應
vip 專屬推薦

**接口地址：** `/top/card`

**呼叫例子：** `/top/card?card_id=1`

### 歌曲推荐（概念版）

說明 : 呼叫此介面，可以取得歌曲推薦

**必選引數：**

`card_id`: 3006: VIP 專屬推薦，3001: 私人專屬好歌，3004: 小眾寶藏佳作，3014: 喜歡這首歌的 TA 也喜歡，3101: 概念 er 新推，3005: 潮流嚐鮮

**可選引數**

`pagesize`: 每頁頁數, 預設為 30

**接口地址：** `/top/card`

**呼叫例子：** `/top/card/youth?card_id=3006`

### 取得歌手和專輯圖片

說明 : 呼叫此介面，可以取得歌手和專輯圖片.

**必選引數：**

`hash`: 歌曲 hash, 可以傳多個，每個以逗號分開

**可選引數：**

`album_id`: 專輯 id, 可以傳多個，每個以逗號分開

`album_audio_id`: 專輯音樂 id, 可以傳多個，每個以逗號分開

`count`: 最多返回多少張圖片，預設為 5

**接口地址：** `/images`

**呼叫例子：** `/images?hash=B04ED0F01ABBB62B9D22EC4616ED8AFE`
`/image?hash=B04ED0F01ABBB62B9D22EC4616ED8AFE,55603312694BF99AD6000C2D0D72D368&album_id=,75013431`

### 取得歌手圖片

說明 : 呼叫此介面，可以取得歌手圖片.

**必選引數：**

`hash`: 歌曲 hash, 可以傳多個，每個以逗號分開

**可選引數：**

`audio_id`: 音樂 id, 可以傳多個，每個以逗號分開

`album_audio_id`: 專輯音樂 id, 可以傳多個，每個以逗號分開

`filename`: 音樂檔名稱, 可以傳多個，每個以逗號分開

`count`: 最多返回多少張圖片，預設為 5

**接口地址：** `/images/audio`

**呼叫例子：** `/images/audio?hash=B04ED0F01ABBB62B9D22EC4616ED8AFE`
`/image/audio?hash=B04ED0F01ABBB62B9D22EC4616ED8AFE,55603312694BF99AD6000C2D0D72D368`

### 取得音樂相關資訊

說明：呼叫此介面，可以取得音樂相關資訊

**必選引數：**

`hash`: 歌曲 hash, 可以傳多個，每個以逗號分開

**接口地址：** `/audio`

**呼叫例子：** `/audio?hash=B04ED0F01ABBB62B9D22EC4616ED8AFE` `/audio?hash=B04ED0F01ABBB62B9D22EC4616ED8AFE,55603312694BF99AD6000C2D0D72D368`

### 取得更多音樂版本

說明：呼叫此介面，可以取得更多版本音樂

**必選引數：**

`album_audio_id`：音樂的 mixsongid/album_audio_id

**可選引數：**

`page`： 頁碼

`pagesize`: 每頁頁數, 預設為 30

`show_type`：是否返回分類

`sort`：排序，支持 `all`，`hot`，`new`

`type`: 分類

`show_detail`：是否返回詳情，否則只返回總數，0：只返回總數，不傳或者其他都返回詳情

**接口地址：** `/audio/related`

**呼叫例子：** `/audio/related?album_audio_id=573120919` `/audio/related?album_audio_id=573120919&show_detail=0`

### 取得音樂伴奏資訊

說明：呼叫此介面，可以取得最佳伴奏資訊

**必選引數：**

`hash`：音樂 hash

`fileName`: 音樂 fileName

`mixid`: 音樂的 mixsongid/album_audio_id

**接口地址：** `/audio/accompany/matching`

**呼叫例子：** `/audio/accompany/matching?fileName=希林娜依高 - Shine Brighter (愈加璀璨)&mixId=637735200&hash=6D431B0507587447B3D7345434DC5825`

### 取得音樂 K 歌數量

說明：呼叫此介面，可以取得音樂 K 歌數量，**引數資訊均來自[取得音樂伴奏資訊](#取得音樂伴奏資訊)**

**必選引數：**

`songId`：音樂 songid, 該欄位需要請求 [取得音樂伴奏資訊](#取得音樂伴奏資訊) 取得

`singerName`：歌手名稱，多個以 `、` 隔開，也可以到 [取得音樂伴奏資訊](#取得音樂伴奏資訊) 中取得

`songHash`：音樂 hash, 該欄位需要請求 [取得音樂伴奏資訊](#取得音樂伴奏資訊) 取得

**接口地址：** `/audio/ktv/total`

**呼叫例子：** `/audio/ktv/total?songId=43522508&singerName=希林娜依高&songHash=99AE5A7B04FF76550E380C3757D3E273`

### 取得音樂詳情

說明：呼叫此介面，可以取得音樂詳情

**必選引數：**

`hash`: 歌曲 hash, 可以傳多個，每個以逗號分開

**接口地址：** `/privilege/lite`

**呼叫例子：** `/privilege/lite?hash=B04ED0F01ABBB62B9D22EC4616ED8AFE`
`/privilege/lite?hash=B04ED0F01ABBB62B9D22EC4616ED8AFE,55603312694BF99AD6000C2D0D72D368`

### 取得音樂專輯/歌手信息

說明：呼叫此介面，可以取得音樂專輯/歌手信息

**必選引數：**

`album_audio_id`: 專輯音樂 id (album_audio_id/MixSongID 均可以), 可以傳多個，每個以逗號分開

**可選引數**

`fields`: 可以傳 `album_info` `authors.base` `base` `audio_info`, `authors.ip`, `extra`, `tags`, `tagmap` 每個 field 以逗號分開

**接口地址：** `/krm/audio`

**呼叫例子：** `/krm/audio?album_audio_id=32155307` `/krm/audio?album_audio_id=32155307&fields=album_info,base,authors.base`

### 私人 FM(對應手機和 pc 端的猜您喜歡)

說明 : 私人 FM

**可選引數：**

`hash`: 音樂 hash, 建議

`songid`: 音樂 songid, 建議

`playtime`: 已播放時間, 建議

`mode`: 取得模式，預設為 normal, normal：發現，small： 小眾，peak：30s

`action`: 預設為 play, garbage: 為不喜歡

`song_pool_id`： 手機版的 AI，0：Alpha 根据口味推荐相似歌曲, 1：Beta 根據風格推薦相似歌曲, 2：Gamma

`is_overplay`: 是否已播放完成

`remain_songcnt`: 剩餘未播放歌曲數, 預設為 0，大于 4 不返回推薦歌曲，建議

**接口地址：** `/personal/fm`

**呼叫例子：** `/personal/fm`

### banner

說明 : 呼叫此介面 , 可取得 banner( 輪播圖 ) 資料

**接口地址：** `/pc/diantai`

**呼叫例子：** `/pc/diantai`

### 樂庫 banner

說明 : 呼叫此介面 , 可取得 樂庫 banner( 輪播圖 ) 資料

**接口地址：** `/yueku/banner`

**呼叫例子：** `/yueku/banner`

### 樂庫電臺

說明 : 呼叫此介面 , 可取得樂庫電臺資料

**接口地址：** `/yueku/fm`

**呼叫例子：** `/yueku/fm`

### 樂庫

說明 : 呼叫此介面 , 可取得手機端樂庫資料

**接口地址：** `/yueku`

**呼叫例子：** `/yueku`

### 電臺

說明 : 呼叫此介面 , 可取得所有電臺資料

**接口地址：** `/fm/class`

**呼叫例子：** `/fm/class`

### 電臺 - 推荐

說明 : 呼叫此介面 , 可取得推薦電臺

**接口地址：** `/fm/recommend`

**呼叫例子：** `/fm/recommend`

### 電臺 - 圖片

說明 : 呼叫此介面 , 可取得對應電臺的圖片

**必選引數：**

`fmid`: fmid，可以傳多個，以逗號分割

**接口地址：** `/fm/image`

**呼叫例子：** `/fm/image?fmid=693` `/fm/image?fmid=693,37`

### 電臺 - 音樂列表

說明 : 呼叫此介面 , 可取得對應電臺的音樂列表

**必選引數：**

`fmid`: fmid，可以傳多個，以逗號分割

**可選引數：**

`fmtype`: fmtype, 可以傳多個，以逗號分割

`fmoffset`: 歌曲偏移，可以傳多個，以逗號分割

`fmsize`: 歌曲列表大小，可以傳多個，以逗號分割

**接口地址：** `/fm/songs`

**呼叫例子：** `/fm/image?fmid=693` `/fm/image?fmid=693,37&fmtype=2,2&fmoffset=,5&fmsize5,3`

### 編輯精選

說明 : 呼叫此介面 , 可取得編輯精選資料

**接口地址：** `/top/ip`

**呼叫例子：** `/top/ip`

### 編輯精選資料

說明 : 呼叫此介面 , 可取得編輯對應資料

**必選引數：**

`id`: ip id

**可選引數：**

`type`: 資料型別，audios: 音樂, albums: 專輯, videos: 影片, author_list: 歌手

`page`： 頁碼

`pagesize`: 每頁頁數, 預設為 30

**接口地址：** `/ip`

**呼叫例子：** `/ip?id=87473` `ip?id=87473&type=author_list`

### 編輯精選歌單

說明：呼叫此介面，可取得編輯精選歌單資料

**必選引數：**

`id`: ip id

**可選引數：**

`page`： 頁碼

`pagesize`: 每頁頁數, 預設為 30

**接口地址：** `/ip/playlist`

**呼叫例子：** `/ip/playlist?id=87473`

### 編輯精選專區

說明：呼叫此介面，可取得編輯精選專區相關內容，若資料中沒有 ip_id，可使用[`/ip/zone/home`](#編輯精選專區詳情)來取得資料

**接口地址：** `/ip/zone`

**呼叫例子：** `/ip/zone`

### 編輯精選專區詳情

說明：呼叫此介面，可取得編輯精選專區詳情，若[`/ip/zone`](#編輯精選專區) 資料中沒有 ip_id，可使用該介面取得資料

**必選引數：**

`id`: ip id

**接口地址：** `/ip/zone/home`

**呼叫例子：** `/ip/zone/home?id=329`

### 領取 VIP（需要登陸，該介面為測試介面,僅限概念版使用，該介面目前不可使用）

說明 : 呼叫此介面 , 每天可領取 1 天 VIP 時長，需要領取 8 次，每次增加 3 小時，該介面來自 KG 概念版，非會員使用者需要自行測試是否可用(儘量別頻繁呼叫)

**接口地址：** `/youth/vip`

**呼叫例子：** `/youth/vip`

### 領取一天 VIP（需要登陸，該介面為測試介面,僅限概念版使用）

說明 : 呼叫此介面 , 領取概念版 VIP，傳入日期可領取改日期一天 VIP，該介面來自 KG 概念版，非會員使用者需要自行測試是否可用(儘量別頻繁呼叫)

注意 ⚠️：建議不要領太多天

**必選引數：**

`receive_day`: 領取 VIP 日期，格式為：2026-01-30

**接口地址：** `/youth/day/vip`

**呼叫例子：** `/youth/day/vip`

### 升級概念版 VIP（需要登入，需要先領取一天 VIP，該介面為測試介面,僅限概念版使用）

說明 : 呼叫此介面 , 可以升級成暢聽 VIP，該介面需要先領取一天 VIP（`/youth/day/vip`），該介面來自 KG 概念版，非會員使用者需要自行測試是否可用(儘量別頻繁
呼叫)

**接口地址：** `/youth/day/vip/upgrade`

**呼叫例子：** `/youth/day/vip/upgrade`

### 取得當月已領取 VIP 天數（需要登陸，該介面為測試介面,僅限概念版使用）

說明 : 呼叫此介面 ,取得當月已領取 VIP 天數

**接口地址：** `/youth/month/vip/record`

**呼叫例子：** `/youth/month/vip/record`

### 取得已領取 VIP 狀態（需要登陸，該介面為測試介面,僅限概念版使用）

說明 : 呼叫此介面 ,取得已領取 VIP 狀態

**接口地址：** `/youth/union/vip`

**呼叫例子：** `/youth/union/vip`

### 取得歌手列表

說明 : 呼叫此介面，可以取得歌手列表.

**可選引數：**

`sextypes`：性別型別，0：全部，1：男，2：女，3：組合

`type`：型別，0：全部，1：華語，2：歐美，3：日韓，4：其他，5：日本，6：韓國

`musician`：音樂人，3：為音樂人,0：預設

`hotsize`：返回熱門數量，預設 30

**接口地址：** `/artist/lists`

**呼叫例子：** `/artist/lists`

### 取得歌手詳情

說明 : 呼叫此介面 , 傳入歌手 id, 可獲得歌手資訊

**必選引數：**

`id`： 歌手 id

**接口地址：** `/artist/detail`

**呼叫例子：** `/artist/detail?id=6539`

### 取得歌手專輯

說明 : 呼叫此介面 , 傳入歌手 id, 可獲得歌手專輯

**必選引數：**

`id`： 歌手 id

**可選引數：**

`page`： 頁碼

`pagesize`: 每頁頁數, 預設為 30

`sort`: 排序，hot : 熱門, new: 最新

**接口地址：** `/artist/albums`

**呼叫例子：** `/artist/albums?id=6539`

### 取得歌手單曲

說明 : 呼叫此介面 , 傳入歌手 id, 可獲得歌手歌曲

**必選引數：**

`id`： 歌手 id

**可選引數：**

`page`： 頁碼

`pagesize`: 每頁頁數, 預設為 30

`sort`: 排序，hot : 熱門, new: 最新

**接口地址：** `/artist/audios`

**呼叫例子：** `/artist/audios?id=6539`

### 取得歌手 MV

說明 : 呼叫此介面 , 傳入歌手 id, 可獲得歌手 MV

**必選引數：**

`id`： 歌手 id

**可選引數：**

`page`： 頁碼

`pagesize`: 每頁頁數, 預設為 30

`tag`: official: 官方版本，live：現場版本，fan：飯製版本，artist: 歌手釋出, all: 取得全部，預設為取得全部

**接口地址：** `/artist/videos`

**呼叫例子：** `/artist/videos?id=6539`

### 關注歌手

說明：呼叫此介面, 傳入歌手 id, 可以關注該歌手（需要登入）

**必選引數：**

`id`: 歌手 id

**接口地址：** `/artist/follow`

**呼叫例子：** `/artist/follow?id=6539`

### 取消關注歌手

說明：呼叫此介面, 傳入歌手 id, 可以取消關注該歌手（需要登入）

**必選引數：**

`id`: 歌手 id

**接口地址：** `/artist/unfollow`

**呼叫例子：** `/artist/unfollow?id=6539`

### 取得關注歌手新歌

說明：呼叫此介面, 可以取得使用者已關注的歌手新歌（需要登入）

**可選引數：**

`last_album_id`: 最後專輯 id

`pagesize`: 每頁頁數, 預設為 30,

`opt_sort`: 排序，1：時間，2：親密度，預設為 1(時間)

**接口地址：** `/artist/follow/newsongs`

**呼叫例子：** `/artist/follow/newsongs`

### 取得影片 url

說明 : 傳入的影片的 hash, 可以取得對應的影片的 url

**必選引數：**

`hash`: 影片 hash

**接口地址：** `/video/url`

**呼叫例子：** `/video/url?hash=3B5EE16299F703AEB0E5C28CB152EDF0`

### 取得歌曲 MV

說明 : 傳入 album_audio_id/MixSongID 取得歌曲 相對應的 mv

**必選引數：**

album_audio_id: 專輯音樂 id (album_audio_id/MixSongID 均可以), 可以傳多個，每個以逗號分開,

**可選引數：**

fields: 支援多個，每個以逗號分隔，支援的值有：mkv,tags,h264,h265,authors

**接口地址：** `/kmr/audio/mv`

**呼叫例子：** `/kmr/audio/mv?album_audio_id=32155307` `/kmr/audio/mv?album_audio_id=32155307&fields=mkv,tags`

### 取得影片相關資訊

說明 : 傳入的影片的 hash, 可以取得對應的影片的相關資訊

**必選引數：**

`hash`: 影片 hash，可以傳多個，以逗號隔開

**接口地址：** `/video/privilege`

**呼叫例子：** `/video/privilege?hash=3B5EE16299F703AEB0E5C28CB152EDF0`

### 取得影片詳情

說明：呼叫此介面，可以取得影片詳情，可以取得更高畫質的影片 hash

**必選引數：**

`id`: 影片 id/video id

**接口地址：** `/video/detail`

**呼叫例子：** `/video/detail?id=11517822`

### 新歌速遞

說明：呼叫此介面，可以取得新歌速遞

**接口地址：** `/top/song`

**呼叫例子：** `/top/song`

### 場景音樂列表

說明：呼叫此介面，可以場景音樂列表

**接口地址：** `/scene/lists`

**呼叫例子：** `/scene/lists`

### 場景音樂詳情

說明：呼叫此介面，可以場景音樂詳情

**必選引數：**

`id`: 場景音樂 scene_id

**接口地址：** `/scene/module`

**呼叫例子：** `/scene/module?id=9`

### 取得場景音樂討論區

說明：呼叫此介面，可以取得場景音樂討論區

**必選引數**

`id`: 場景音樂 scene_id

**可選引數：**

`page`： 頁碼

`pagesize`: 每頁頁數, 預設為 30

`sort`: 排序，rec: 推荐，hot: 熱門，new: 最新, 預設為推薦

**接口地址：** `/scene/list/v2`

**呼叫例子：** `/scene/list/?id=9`

### 取得場景音樂模組 Tag

說明：呼叫此介面，可以取得場景模組 Tag

**必選引數**

`id`: 場景音樂 scene_id

`module_id`: 場景音樂 module_id

**可選引數：**

**接口地址：** `/scene/module/info`

**呼叫例子：** `/scene/module/info?id=9&module_id=83`

### 取得場景音樂歌單列表

說明：呼叫此介面，可以取得場景音樂歌單列表

**必選引數**

`tag_id`: 場景音樂 tag_id

**可選引數：**

`page`： 頁碼

`pagesize`: 每頁頁數, 預設為 30

**接口地址：** `/scene/collection/list`

**呼叫例子：** `/scene/collection/list?tag_id=42391`

### 取得場景音樂影片列表

說明：呼叫此介面，可以取得場景音樂影片列表

**必選引數**

`tag_id`: 場景音樂影片 tag_id

**可選引數：**

`page`： 頁碼

`pagesize`: 每頁頁數, 預設為 30

**接口地址：** `/scene/video/list`

**呼叫例子：** `/scene/video/list?tag_id=42399`

### 取得場景音樂音樂列表

說明：呼叫此介面，可以取得場景音樂音樂列表

**必選引數**

`id`: 場景音樂 scene_id

`module_id`: 場景音樂 module_id

`tag`: 場景音樂 tag_id

**可選引數：**

`page`： 頁碼

`pagesize`: 每頁頁數, 預設為 30

**接口地址：** `/scene/audio/list`

**呼叫例子：** `/scene/audio/list?id=9&module_id=173&tag=42391`

### 每日推荐

說明：呼叫此介面，可以取得每日推薦列表

**可選引數：**

`platform`：裝置型別，預設為 ios,支持 android 和 ios

**接口地址：** `/everyday/recommend`

**呼叫例子：** `/everyday/recommend`

### 歷史推薦

說明：呼叫此介面，可以取得歷史推薦

**可選引數：**

`mode`：當 mode 為 list 時，則返回歷史推薦列表，當 mode 為 song 時則返回當前歌曲列表，支援引數為：list 和 song,

`history_name`: 當 mode 為 song 該引數為必選引數。

`date`: 當 mode 為 song 該引數為必選引數。

`platform`：裝置型別，預設為 ios,支持 android 和 ios

**接口地址：** `/everyday/history`

**呼叫例子：** `/everyday/history` `/everyday/history?mode=song&history_name=RT_336d5ebc5436534e61d16e63ddfca327_20240106&date=20240106`

### 風格推薦

說明：呼叫此介面，可以取得風格推薦

**可選引數：**

`platform`：裝置型別，預設為 ios,支持 android 和 ios

`tagids`：支援多個，每個以逗號分隔，該介面下可取得 tag 信息

**接口地址：** `/everyday/style/recommend`

**呼叫例子：** `/everyday/style/recommend` `/everyday/style/recommend?tagids=S14,S15,S16`

### 排行列表

說明：呼叫此介面，可以取得排行榜列表

**可選引數：**

`withsong`：是否返回歌曲（部分）

**接口地址：** `/rank/list`

**呼叫例子：** `/rank/list`

### 排行榜推荐列表

說明：呼叫此介面，可以取得排行榜推薦列表

**接口地址：** `/rank/top`

**呼叫例子：** `/rank/top`

### 排行榜往期列表

說明：呼叫此介面，可以取得排行榜往期列表

**必選引數：**

`rankid`：排行榜 id

**可選引數：**

`rank_cid`：排行榜 cid

**接口地址：** `/rank/vol`

**呼叫例子：** `/rank/vol?rankid=8888`

### 排行榜信息

說明：呼叫此介面，可以取得排行榜資訊

**必選引數：**

`rankid`：排行榜 id

**可選引數：**

`rank_cid`：排行榜 cid

`album_img`：是否返回專輯圖片，1：返回，0：不返回，預設返回

`zone`：排行榜 zone

**接口地址：** `/rank/info`

**呼叫例子：** `/rank/info?rankid=8888`

### 排行榜歌曲列表

說明：呼叫此介面，可以獲排行榜歌曲列表

**必選引數：**

`rankid`：排行榜 id

**可選引數：**

`rank_cid`：若需要返回往期歌曲列表，則該引數為必填，否則預設返回最新一期，[`/rank/vol`](#排行榜往期列表) 返回值中，`volid` 則為該引數

`page`： 頁碼

`pagesize`: 每頁頁數, 預設為 30

**接口地址：** `/rank/audio`

**呼叫例子：** `/rank/audio?rankid=8888` `/rank/audio?rankid=8888&rank_cid=76442`

### 歌曲收藏數

說明 : 呼叫此介面 , 傳入音樂 mixsongids 引數 , 可獲得該音樂的收藏數( 不需要登入 )

**必選引數：**

`mixsongids`：音樂 mixsongid，多個以逗號分隔

**接口地址：** `/favorite/count`

**呼叫例子：** `/favorite/count?mixsongids=368015985,368015986` `/favorite/count?mixsongids=368015985`

### 歌曲評論數

說明 : 呼叫此介面 , 傳入音樂 hash/special_id 引數 , 可獲得該音樂的評論數( 不需要登入 )

**必選引數：**

`hash`：音樂 hash

`special_id`：為 評論下的 special_child_id 字段

**接口地址：** `/comment/count`

**呼叫例子：** `/comment/count?hash=98eb07ad8eaf74bf56dece55518ad63e` `/comment/count?special_id=20505418`

### 歌曲評論

說明 : 呼叫此介面 , 傳入音樂 mixsongid 引數 , 可獲得該音樂的所有評論 ( 不需要登入 )

**必選引數：**

`mixsongid`：音樂 mixsongid

**可選引數：**

`page`： 頁碼

`pagesize`: 每頁頁數, 預設為 30

`show_classify`： 是否返回分類列表，0 為不返回，1 為返回

`show_hotword_list`：是否返回熱詞，0 為不返回，1 為返回

**接口地址：** `/comment/music`

**呼叫例子：** `/comment/music?mixsongid=302362878`

### 歌曲評論-根據分類返回

說明 : 呼叫此介面 , 傳入音樂 mixsongid 和 type_id 引數 , 可獲得該音樂的分類評論 ( 不需要登入 )

**必選引數：**

`mixsongid`：音樂 mixsongid

`type_id`：分類 id

**可選引數：**

`page`： 頁碼

`pagesize`: 每頁頁數, 預設為 30

`sort`：排序，1 為正序，2 為倒序

**接口地址：** `/comment/music/classify`

**呼叫例子：** `/comment/music/classify?mixsongid=302362878&type_id=12`

### 歌曲評論-根據熱詞返回

說明 : 呼叫此介面 , 傳入音樂 mixsongid 和 hot_word 引數 , 可獲得該音樂的熱詞評論 ( 不需要登入 )

**必選引數：**

`mixsongid`：音樂 mixsongid

`hot_word`：熱詞

**可選引數：**

`page`： 頁碼

`pagesize`: 每頁頁數, 預設為 30

**接口地址：** `/comment/music/hotword`

**呼叫例子：** `/comment/music/hotword?mixsongid=302362878&hot_word=生活`

### 樓層評論

說明 : 呼叫此介面 , 傳入資源 special_id 和資源型別 tid 和資源 mixsongid 引數, 可獲得該資源的歌曲樓層評論

**必選引數：**

`special_id`：為 評論下的 special_child_id 字段

`mixsongid`：為 歌曲的 mixsongid

`tid`：評論 id

**可選引數：**

`page`： 頁碼

`pagesize`: 每頁頁數, 預設為 30

**接口地址：** `/comment/floor`

**呼叫例子：** `/comment/floor?special_id=100285259&mixsongid=302362878&tid=678433417`

### 歌單評論

說明 : 呼叫此介面 , 傳入歌單 id 引數 , 可獲得該歌單的所有評論 ( 不需要登入 )

**必選引數：**

`id`：歌單 global_collection_id

**可選引數：**

`page`： 頁碼

`pagesize`: 每頁頁數, 預設為 30

`show_classify`： 是否返回分類列表，0 為不返回，1 為返回

`show_hotword_list`：是否返回熱詞，0 為不返回，1 為返回

**接口地址：** `/comment/playlist`

**呼叫例子：** `/comment/playlist?id=collection_3_1373407643_366_0`

### 專輯評論

說明 : 呼叫此介面 , 傳入 專輯 id 引數 , 可獲得該專輯的所有評論 ( 不需要登入 )

`id`：專輯 id

**可選引數：**

`page`： 頁碼

`pagesize`: 每頁頁數, 預設為 30

`show_classify`： 是否返回分類列表，0 為不返回，1 為返回

`show_hotword_list`：是否返回熱詞，0 為不返回，1 為返回

**接口地址：** `/comment/album`

**呼叫例子：** `/comment/album?id=collection_3_1373407643_366_0`

### 提交聽歌歷史

說明：提交聽歌歷史後，支援在其他裝置上檢視聽歌歷史

**必選引數：**

`mxid`： 專輯音樂 id (album_audio_id/MixSongID 均可以)

**可選引數：**

`ot`：當前時間戳, 秒級，不要傳入毫秒級，否者會返回錯誤，或者從 [`取得伺服器時間`](#取得伺服器時間) 中取得

`pc`: 當前播放次數，更新播放次數，當伺服器的值大於傳入值時，將維持服務最大值，否則更新

**接口地址：** `/playhistory/upload`

**呼叫例子：** `/playhistory/upload?mxid=32155307`

### 取得伺服器時間

說明：取得伺服器時間，返回伺服器時間戳

**接口地址：** `/server/now`

**呼叫例子：** `/server/now`

### 刷刷

說明：取得刷刷影片

**接口地址：** `/brush`

**呼叫例子：** `/brush`

### AI 推荐

說明：傳入 album_audio_id/MixSongID 取得 AI 推荐歌曲

**必選引數：**

`album_audio_id`： 專輯音樂 id (album_audio_id/MixSongID 均可以), 可以傳多個，每個以逗號分開,

**接口地址：** `/ai/recommend`

**呼叫例子：** `/ai/recommend?album_audio_id=274565080` `/ai/recommend?album_audio_id=274565080,68435124`

### 曲譜 - 取得歌曲曲譜

說明 : 呼叫此介面，傳入歌曲 album_audio_id/MixSongID 可獲得該歌曲的曲譜，注意：需要自己解析，別問我，我也看不懂

**必選引數：**

`album_audio_id`：音樂的 mixsongid/album_audio_id

**可選引數：**

`instruments`：曲譜型別 預設為 1，1：吉他， 2：尤克里里，3：鋼琴，4：簡譜

`level`： 等級/難度 預設為 0， 吉他（1: 進階, 2：基礎，0：中級），尤克里裡/鋼琴（0：基礎，1：進階）,簡譜（0：基礎）

**接口地址：** `/sheet/song`

**呼叫例子：** `/sheet/song?album_audio_id=68435136`

### 曲譜 - 曲譜詳情

說明 : 呼叫此介面，傳入曲譜 opern_id 可獲得該曲譜詳情，**注意：需要自己解析，別問我，我也看不懂**

**必選引數：**

`opern_id`：曲譜 id,

**接口地址：** `/sheet/detail`

**呼叫例子：** `/sheet/detail?id=68435136_1_0`

### 曲譜 - 曲譜排行榜

說明 : 呼叫此介面，可以取得推薦排行榜

**可選引數：**

`instruments`：曲譜型別 預設為 1，1：吉他， 2：尤克里里，3：鋼琴，4：簡譜

`level`： 等級/難度 預設為 0， 吉他（1: 進階, 2：基礎，0：中級），尤克里裡/鋼琴（0：基礎，1：進階）,簡譜（0：基礎）

`page`：頁數

`pagesize `: 每頁頁數, 預設為 30

**接口地址：** `/sheet/rank`

**呼叫例子：** `/sheet/rank`

### 曲譜 - 曲譜廣場

說明 : 呼叫此介面，可以取得推薦曲譜

**可選引數：**

`instruments`：曲譜型別 預設為 1，1：吉他， 2：尤克里里，3：鋼琴，4：簡譜

`level`： 等級/難度 預設為 0， 吉他（1: 進階, 2：基礎，0：中級），尤克里裡/鋼琴（0：基礎，1：進階）,簡譜（0：基礎）

`page`：頁數

`pagesize `: 每頁頁數, 預設為 30

`tagid`: 標籤, 通過 `/sheet/tags` 取得

**接口地址：** `/sheet/explore`

**呼叫例子：** `/sheet/explore`

### 曲譜 - 曲譜標籤

說明 : 呼叫此介面，可以取得曲譜標籤

**接口地址：** `/sheet/tags`

**呼叫例子：** `/sheet/tags`

### 頻道 - 取得使用者所有頻道

說明：登入後呼叫此介面，可以取得使用者所有訂閱的頻道

**可選引數：**

`page`：頁數

`pagesize `: 每頁頁數, 預設為 30

**接口地址：** `/youth/channel/all`

**呼叫例子：** `/youth/channel/all`

### 頻道 - 詳情

說明：呼叫此介面，傳入 `global_collection_id / channel_id` 可以取得頻道詳情

**必選引數：**

`global_collection_id`：頻道 id (global_collection_id / channel_id 均可以), 可以傳多個，每個以逗號分開,

**接口地址：** `/youth/channel/detail`

**呼叫例子：** `/youth/channel/detail?global_collection_id=11576464149`

### 頻道 - 頻道安利

說明：呼叫此介面，傳入 `global_collection_id / channel_id` 可以取得頻道安利

**必選引數：**

`global_collection_id`：頻道 id (global_collection_id / channel_id 均可以)

**接口地址：** `/youth/channel/amway`

**呼叫例子：** `/youth/channel/amway?global_collection_id=11576464149`

### 頻道 - 相似頻道

說明：呼叫此介面，傳入 `global_collection_id / channel_id` 可以取得相似頻道

**必選引數：**

`channel_id`：頻道 id (global_collection_id / channel_id 均可以)

**接口地址：** `/youth/channel/similar`

**呼叫例子：** `/youth/channel/similar?channel_id=11576464149`

### 頻道 - 訂閱

說明：登入後呼叫此介面， 傳入 `global_collection_id / channel_id` 可訂閱頻道

**必選引數：**

`global_collection_id`：頻道 id (global_collection_id / channel_id 均可以)

**可選引數：**

`t`：1 為訂閱，0 為取消訂閱，不傳預設為訂閱

**接口地址：** `/youth/channel/sub`

**呼叫例子：** `/youth/channel/sub?global_collection_id=11576464149` `/youth/channel/sub?global_collection_id=11576464149&t=0`

### 頻道 - 音樂故事

說明：呼叫此介面，傳入 `global_collection_id / channel_id` 可以取得音樂故事

**必選引數：**

`global_collection_id`：頻道 id (global_collection_id / channel_id 均可以)

**可選引數：**

`page`：頁數

`pagesize `: 每頁頁數, 預設為 30

**接口地址：** `/youth/channel/song`

**呼叫例子：** `/youth/channel/song?global_collection_id=11576464149`

### 頻道 - 音樂故事詳情

說明：呼叫此介面，傳入 `global_collection_id / channel_id` 和 `fileid` 可以取得音樂故事詳情

**必選引數：**

`global_collection_id`：頻道 id (global_collection_id / channel_id 均可以)

`fileid`: 音樂故事 fileid

**接口地址：** `/youth/channel/song/detail`

**呼叫例子：** `/youth/channel/song/detail?global_collection_id=11576464149&fileid=1720958083456581`

### 動態 - 最常訪問

說明：登入後呼叫此介面，可以取得經常訪問的頻道和使用者

**接口地址：** `/youth/dynamic/recent`

**呼叫例子：** `/youth/dynamic/recent`

### 取得使用者公開的音樂

說明：呼叫此介面，可以取得使用者公開的音樂

**必選引數：**

`userid`：使用者 id

**可選引數：**

`page`：頁數

`pagesize `: 每頁頁數, 預設為 30

**接口地址：** `/youth/user/song`

**呼叫例子：** `/youth/user/song?userid=1354894105`

### 聽書 - 每日推荐

**可選引數：**

`page`：頁數

`pagesize `: 每頁頁數, 預設為 30

**接口地址：** `/longaudio/daily/recommend`

**呼叫例子：** `/longaudio/daily/recommend`

### 聽書 - 排行榜推荐

**接口地址：** `/longaudio/rank/recommend`

**呼叫例子：** `/longaudio/rank/recommend`

### 聽書 - VIP 推荐

**接口地址：** `/longaudio/vip/recommend`

**呼叫例子：** `/longaudio/vip/recommend`

### 聽書 - 每周推荐

**接口地址：** `/longaudio/week/recommend`

**呼叫例子：** `/longaudio/week/recommend`

### 聽書 - 專輯詳情

**必選引數：**

`album_id`: 專輯 id 可以傳多個，每個以逗號分開,

**接口地址：** `/longaudio/album/detail`

**呼叫例子：** `/longaudio/album/detail?album_id=56655759`

### 聽書 - 專輯音樂列表

**必選引數：**

`album_id`: 專輯 id 可以傳多個

**接口地址：** `/longaudio/album/audios`

**呼叫例子：** `/longaudio/album/audios?album_id=56655759`

### 歌曲詳情 - 歌曲成績單

說明：呼叫此介面，可以取得`歌曲詳情`里面的`歌曲成績單`信息

**必選引數：**

`album_audio_id`： 專輯音樂 id (album_audio_id/MixSongID 均可以),

**接口地址：** `/song/ranking`

**呼叫例子：** `/song/ranking?album_audio_id=32155307`

### 歌曲詳情 - 歌曲成績單詳情

說明：登陸後呼叫此介面，可以取得更詳細的歌曲成績單資訊

**必選引數：**

`album_audio_id`： 專輯音樂 id (album_audio_id/MixSongID 均可以),

**可選引數：**

`page`：頁數

`pagesize `: 每頁頁數, 預設為 30

**接口地址：** `/song/ranking/filter`

**呼叫例子：** `/song/ranking/filter?album_audio_id=32155307`

### 驗證碼 - 取得驗證碼格式

說明：碰到錯誤碼 20028 時，可呼叫該介面取得驗證碼的格式。

**必選引數：**

`eventid`：當請求出現錯誤碼為 20028 時，一般會返回

**接口地址：** `/get/verify/info`

**呼叫例子：** `/get/verify/info?eventid=gz_tx_event_xxx`

### 驗證碼 - 驗證驗證碼格式

說明：通過驗證碼後通過該請求驗證。（目前僅實現了騰訊驗證碼，其他的沒碰到）

**必選引數：**

`eventid`：當請求出現錯誤碼為 20028 時，一般會返回

`v_type`：`/get/verify/info` 下取得

`verifycode`：通過滑塊驗證碼等取得

`sid`：通過 wasm 取得，具體可檢視 `public\login_captcha.html`

`edt`：同上

**接口地址：** `/verify/user/info`

**呼叫例子：** `/verify/user/info?eventid=gz_tx_event_xxx&v_type=xx&verifycode=xxx&sid=xxx&edt=xxx`

### 聽歌識曲

說明：呼叫此介面，傳入 PCM 音訊資料（`application/octet-stream`），可識別歌曲資訊。**該介面必須使用 POST 請求**

**必選引數：**

`data`：PCM 音訊二進位制資料（16bit 取樣，通過 POST body 以 `application/octet-stream` 格式傳入）

**接口地址：** `/audio/match`

**呼叫例子：** 使用 POST 請求，`Content-Type: application/octet-stream`，body 為 PCM 二進位制資料

```javascript
// 前端示例
const res = await fetch('/audio/match', {
  method: 'POST',
  headers: { 'Content-Type': 'application/octet-stream' },
  body: pcmArrayBuffer,
});
```

## License

[The MIT License (MIT)](https://github.com/MakcRe/KuGouMusicApi/blob/main/LICENSE)
