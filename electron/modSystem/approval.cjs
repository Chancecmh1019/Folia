// electron/modSystem/approval.cjs
// Whether a mod may run. The user's approval of a mod is stored together with
// the digest of the files it was given for, and holds only while the files are
// those; the native dialog that asks for it, with its text in the four
// languages, is here too. Cut out of modSystem.cjs. How a digest and a
// signature are computed stays in modDigest.cjs and modSignature.cjs.

'use strict';

const path = require('path');
// original-fs: a mod folder is read as files, as the digest reads it (rawFs.cjs).
const { rawFs: fs } = require('./rawFs.cjs');
const { resolveModNativeFile } = require('./nativeFiles.cjs');
const { dialog } = require('electron');

const { shortDigest } = require('./modDigest.cjs');

// Native confirmation dialog copy. The main process cannot reach the renderer's
// i18n bundle, so the four shipped locales are mirrored here like main.cjs's
// own dialog strings.
const TRUST_DIALOG_LOCALE = {
    'zh-TW': {
        title: '啟用模組',
        message: (name, id) => `確定要啟用模組「${name}」（${id}）嗎？`,
        risk: '模組是第三方程式碼。啟用後它以應用的完整權限執行，能讀寫檔案、存取網路、改動任意設定。只啟用您信任來源的模組。',
        permissions: '宣告的權限：',
        noPermissions: '宣告的權限：無',
        platformRead: (platforms) => `以您的帳號讀取平台資料（實驗介面 platform.raw）：${platforms}。模組會以您在 Folia 登入的帳號讀取這些平台上的資料，例如聽歌記錄。`,
        platformWrite: (platforms) => `以您的帳號改動平台資料：${platforms}。模組還可以改動這些平台帳號裡的內容，例如按讚、歌單和追蹤。`,
        queueReplace: '替換播放佇列（playback.queue）：模組可以一次換掉整個播放佇列，並結束私人 FM。替換後 Folia 會提示是哪個模組換的；在佇列再被改動之前，可以撤銷回替換前的佇列。',
        equalizerControl: '會改寫您的音效設定（equalizer.control）：模組可以切換您的音效預設，或換上它自己的等化器曲線。您的自訂音效不會被覆蓋，在音訊效果器裡隨時可以換回。',
        renderQuality: '會改寫歌詞畫布的繪製品質（visualizer.renderQuality）：模組可以修改「動畫與效能」裡的歌詞畫布解析度與抗鋸齒，用 canvas / WebGL 畫的歌詞樣式會跟著變。各樣式自己單獨指定的設定不受影響，在「動畫與效能」裡隨時可以改回。',
        visualizerMode: '會切換您的歌詞動畫樣式（visualizer.mode）：模組可以替您換歌詞樣式，和您在播放頁切換一樣（「每首歌隨機歌詞動畫」也會隨之關掉）。在播放頁隨時可以換回。',
        visualizerTuning: '會改寫歌詞樣式的設定（visualizer.tuning）：模組可以修改內建歌詞樣式自己的選項，例如鏡頭、動效和裝飾。解析度等畫質設定不受影響，在樣式設定裡隨時可以改回。',
        visualizerScene: '模組可切換或關閉播放場景，不會變更畫質、設定或座位圖。您可以隨時在播放面板切換回來。',
        visualizerBeatEffects: '會改寫智慧動感模式的動感效果（visualizer.beatEffects）：模組可以開關各歌詞樣式的動感效果、調整強度。智慧動感模式本身（關閉 / 只用已分析 / 開啟）始終由您決定；但在「開啟」下，模組開啟的效果會讓 GPU 為沒分析過的歌做對應的分析（按鼓點的效果要分離鼓聲）。',
        visualizerBackground: '會切換您的背景（visualizer.background）：模組可以替您換播放頁的背景，和您在背景選擇器裡切換一樣。各背景自己的圖片和選項不受影響，在播放頁隨時可以換回。',
        visualizerAnimationIntensity: '會改寫動畫強度（visualizer.animationIntensity）：模組可以替您調整歌詞和背景動畫的強度，和您在播放頁面板裡調整一樣。隨時可以改回。',
        themeWrite: '會把模組自己的主題蓋在歌曲主題上（theme.write）：模組可以換掉播放頁的配色，不會改動您存下的主題。您一選主題就會撤下，在播放頁面板裡也可以隨時撤下。',
        location: '安裝位置：',
        fingerprint: '內容指紋：',
        client: '介面程式碼：',
        noClient: '介面程式碼：無',
        experimental: '選用的實驗介面：',
        embedOrigins: '可嵌入的外部網頁：',
        folia: '需要的 Folia 版本：',
        verifiedRisk: '這個模組帶有效的 Folium 官方簽名：經過官方審查，簽名後沒有改動。啟用後它仍以應用的完整權限執行。',
        signatureVerified: (key) => `簽名：官方認證（${key}）`,
        betaRisk: '這是先行測試版：只通過了安全審查，功能可能不完整甚至無法工作。啟用後它以應用的完整權限執行。',
        signatureBeta: (key) => `簽名：先行測試（${key}）`,
        signatureUnsigned: '簽名：無（未經官方審查的第三方模組）',
        signatureInvalid: (reason) => `簽名：不匹配（${reason}）。模組內容在簽名後被修改，或簽名無效，這份簽名不能作為審查依據。`,
        rebind: '本次確認僅對當前檔案內容生效；模組檔案發生變化後需要重新確認。',
        devSource: '開發模式：這個模組位於原始碼目錄的 mods/ 中，確認後修改它的檔案不會撤銷本次確認。安裝版和使用者模組目錄中的模組沒有這項豁免。',
        sourceIntro: (sources) => `這個模組提供音源：${sources}。它會保管您在這些平台的登入，不受模組的網路和儲存限額約束，並隨應用一起啟動。`,
        takeover: (ids) => `它會接管這個安裝沒有帶的音源：${ids}，並用上您在這些平台已有的登入（佇列、歷史、歌單裡這些平台的歌也接著用）。`,
        takeoverData: (items) => `它要接的舊資料：${items}`,
        takeoverNative: (names) => `它帶著自己的原生程式，會直接在您的電腦上執行（不是應用帶的那份）：${names}`,
        certificateExceptions: (hosts) => `對這些網域放寬證書檢查：${hosts}`,
        lyricRelayHosts: (hosts) => `經應用轉送歌詞請求的網域：${hosts}`,
        selfSignedUserServers: (sources) => `連線您自己填寫的伺服器（例如家裡的 NAS）時接受它的自簽證書：${sources}`,
        overrideTitle: '用新版本替換內建模組',
        overrideMessage: (name, id, version, builtinVersion) => `用 ${version} 版替換內建的「${name}」（${id}，${builtinVersion} 版）嗎？`,
        overrideDetail: '這個副本帶有有效的 Folium 官方簽名，版本高於隨應用安裝的內建副本。確認後它替代內建副本執行，沿用內建副本的登入和資料；刪掉它就回到內建副本。啟用後它仍以應用的完整權限執行。',
        overrideConfirm: '替換',
        clearTitle: '清除音源資料',
        clearMessage: (id) => `清除音源「${id}」的資料嗎？`,
        clearDetail: '它會登出，並刪掉下面這些。刪掉的找不回來；停用音源不會刪這些。',
        clearConfirm: '清除',
        enable: '仍要啟用',
        communityTitle: '開啟社群模組',
        communityMessage: '允許安裝和執行社群模組嗎？',
        communityDetail: '社群模組是第三方程式碼，沒有 Folia 的官方簽名，可能也沒有經過安全審查。開啟後可以從 zip 或模組市場安裝任何模組；之前確認過的模組會立刻執行，其餘每個模組啟用前仍會單獨確認。啟用的模組以應用的完整權限執行。',
        communityConfirm: '開啟',
        rangeTitle: '嘗試載入版本宣告已過期的模組',
        rangeMessage: (name, id) => `仍要嘗試載入「${name}」（${id}）嗎？`,
        rangeBatchMessage: (count) => `仍要嘗試載入這 ${count} 個版本宣告已過期的模組嗎？`,
        rangeDetail: (range, version) => `作者宣告它只支援 Folia ${range}，當前是 ${version}。它多半還能用，但可能出錯或功能不全；出了問題請向模組作者回報，不要回報到 Folia。模組更新後要重新確認。`,
        rangeFeedback: (url) => `回報位址：${url}`,
        rangeConfirm: '嘗試載入',
        uninstallTitle: '解除安裝模組',
        uninstallMessage: (name, id) => `解除安裝模組「${name}」（${id}）嗎？`,
        uninstallDetail: '模組資料夾會移到回收站，它存下的資料保留。',
        uninstallOverride: '解除安裝後回到隨應用安裝的內建版本。',
        uninstallConfirm: '解除安裝',
        cancel: '取消',
    },
    en: {
        title: 'Enable mod',
        message: (name, id) => `Enable the mod "${name}" (${id})?`,
        risk: 'Mods are third-party code. Once enabled, a mod runs with the full privileges of the app: it can read and write files, reach the network and change any setting. Only enable mods from sources you trust.',
        permissions: 'Declared permissions: ',
        noPermissions: 'Declared permissions: none',
        platformRead: (platforms) => `Reads platform data as you (experimental platform.raw): ${platforms}. The mod can read data on these platforms with the account you signed in to Folia with, such as your listening records.`,
        platformWrite: (platforms) => `Changes platform data as you: ${platforms}. The mod can also change what these platform accounts hold, such as likes, playlists and follows.`,
        queueReplace: 'Replaces the play queue (playback.queue): the mod can swap out the whole play queue in one go, which also ends Personal FM. Folia then says which mod replaced it; until the queue changes again, you can undo that and get the queue from before back.',
        equalizerControl: 'Changes your sound settings (equalizer.control): the mod can switch your sound preset, or put its own equalizer curve in place. Your custom sounds are never overwritten, and you can switch back in Audio effects at any time.',
        renderQuality: 'Changes the lyric canvas render quality (visualizer.renderQuality): the mod can change the lyric canvas resolution and anti-aliasing in Performance & motion, which lyric styles drawn with canvas or WebGL follow. What you set in the settings of a style itself is left as it is, and you can change it back in Performance & motion at any time.',
        visualizerMode: 'Switches your lyric animation style (visualizer.mode): the mod can change the lyric style for you, as you do in the player panel ("random lyric animation for every song" is switched off with it). You can switch back in the player panel at any time.',
        visualizerTuning: 'Changes the settings of lyric styles (visualizer.tuning): the mod can change the options of the builtin lyric styles, such as the camera, motion and decorations. Quality settings such as resolution are left as they are, and you can change them back in the style settings at any time.',
        visualizerBeatEffects: 'Changes the beat effects of smart beat mode (visualizer.beatEffects): the mod can switch the beat effects of each lyric style on or off and change their strength. Smart beat mode itself (Off / Analysed only / On) is always yours to choose; under On, though, the effects the mod switches on make the GPU analyse songs not yet analysed for them (effects on drum hits separate the drums).',
        visualizerBackground: 'Switches your background type (visualizer.background): the mod can change the background of the player for you, as you do in the background picker. Each background\'s own pictures and options are left as they are, and you can switch back in the player panel at any time.',
        visualizerAnimationIntensity: 'Changes the animation intensity (visualizer.animationIntensity): the mod can change how lively the lyrics and the background move, as you do in the player panel. You can change it back at any time.',
        visualizerScene: 'Switches your player scene (visualizer.scene): the mod can pick a scene for you or turn it off, as you do in the "Scene" row of the player panel. The scene\'s own quality, settings and seat map are left as they are, and you can switch back in the player panel at any time.',
        themeWrite: 'Lays the mod\'s own theme over the song\'s theme (theme.write): the mod can change the colors of the player; the themes you saved are left as they are. Any theme you choose ends it, and you can take it off in the player panel at any time.',
        location: 'Installed at: ',
        fingerprint: 'Content fingerprint: ',
        client: 'UI code: ',
        noClient: 'UI code: none',
        experimental: 'Experimental APIs opted into: ',
        embedOrigins: 'External pages it may embed: ',
        folia: 'Needs Folia ',
        verifiedRisk: 'This mod carries a valid official Folium signature: it was reviewed and has not changed since signing. Once enabled it still runs with the full privileges of the app.',
        signatureVerified: (key) => `Signature: officially verified (${key})`,
        betaRisk: 'This is a preview build: it passed the security review only, and its features may be incomplete or not work at all. Once enabled it runs with the full privileges of the app.',
        signatureBeta: (key) => `Signature: preview build (${key})`,
        signatureUnsigned: 'Signature: none (a third-party mod not reviewed by Folium)',
        signatureInvalid: (reason) => `Signature: does not match (${reason}). The mod was changed after signing, or the signature is invalid; the signature can no longer vouch for it.`,
        rebind: 'This confirmation applies to the current files only; the mod must be confirmed again after its code changes.',
        devSource: 'Development mode: this mod is in the source tree\'s mods/ directory, so editing its files after this confirmation does not revoke it. Installed builds and the user mods directory have no such exemption.',
        sourceIntro: (sources) => `This mod provides music sources: ${sources}. It keeps your sign-in on these platforms, is not held to the network and storage limits of mods, and starts together with the app.`,
        takeover: (ids) => `It takes over sources this installation does not carry: ${ids}, and uses the sign-in you already have on these platforms (their songs in your queue, history and playlists keep working too).`,
        takeoverData: (items) => `Old data it takes over: ${items}`,
        takeoverNative: (names) => `It brings native programs of its own, which run directly on your computer (not the ones the app ships): ${names}`,
        certificateExceptions: (hosts) => `Relaxes certificate checks for these hosts: ${hosts}`,
        lyricRelayHosts: (hosts) => `Hosts whose lyric requests the app relays: ${hosts}`,
        selfSignedUserServers: (sources) => `Accepts a self-signed certificate from a server you enter yourself (such as a NAS at home): ${sources}`,
        overrideTitle: 'Replace a built-in mod with a newer version',
        overrideMessage: (name, id, version, builtinVersion) => `Replace the built-in "${name}" (${id}, version ${builtinVersion}) with version ${version}?`,
        overrideDetail: 'This copy carries a valid official Folium signature and is newer than the built-in copy installed with the app. Once confirmed it runs instead of the built-in copy and keeps its sign-in and data; removing it brings the built-in copy back. It still runs with the full privileges of the app.',
        overrideConfirm: 'Replace',
        clearTitle: 'Clear source data',
        clearMessage: (id) => `Clear the data of the source "${id}"?`,
        clearDetail: 'It is signed out and everything below is removed. What is removed cannot be brought back; turning a source off removes none of it.',
        clearConfirm: 'Clear',
        enable: 'Enable anyway',
        communityTitle: 'Turn on community mods',
        communityMessage: 'Allow installing and running community mods?',
        communityDetail: 'Community mods are third-party code without an official Folia signature, and may not have had a security review. Once this is on, any mod can be installed from a zip or the mod market; mods you confirmed before run at once, and any other mod is still confirmed on its own before it is enabled. An enabled mod runs with the full privileges of the app.',
        communityConfirm: 'Turn on',
        rangeTitle: 'Try a mod whose version range has expired',
        rangeMessage: (name, id) => `Try loading "${name}" (${id}) anyway?`,
        rangeBatchMessage: (count) => `Try loading these ${count} mods whose version range has expired?`,
        rangeDetail: (range, version) => `Its author says it supports Folia ${range}; this is ${version}. It will most likely still work, but it may fail or miss features. Report problems to the mod's author, not to Folia. After the mod updates you are asked again.`,
        rangeFeedback: (url) => `Report problems at: ${url}`,
        rangeConfirm: 'Try loading',
        uninstallTitle: 'Uninstall mod',
        uninstallMessage: (name, id) => `Uninstall the mod "${name}" (${id})?`,
        uninstallDetail: 'The mod folder is moved to the trash; the data it saved is kept.',
        uninstallOverride: 'The built-in version installed with the app runs again.',
        uninstallConfirm: 'Uninstall',
        cancel: 'Cancel',
    },
    ja: {
        title: "モジュールを有効にする",
        message: (name, id) => `「${name}」（${id}）を有効にしますか？`,
        risk: "モジュールは第三者のコードです。有効にすると、アプリのすべての権限で動作し、ファイルの読み書き、ネットワークへの接続、任意の設定の変更が可能になります。信頼できる配布元のモジュールだけを有効にしてください。",
        permissions: "宣言された権限：",
        noPermissions: "宣言された権限：なし",
        platformRead: (platforms) => `お使いのアカウントでサービスのデータを読み取ります（実験的API platform.raw）：${platforms}。Foliaにログインしたアカウントで、これらのサービスの再生履歴などを読み取れます。`,
        platformWrite: (platforms) => `お使いのアカウントでサービスのデータを変更します：${platforms}。これらのサービスのお気に入り、プレイリスト、フォローなども変更できます。`,
        queueReplace: "再生キューを置き換えます（playback.queue）。キュー全体が一度に置き換わり、パーソナルFMも終了します。Foliaは置き換えたモジュールを通知します。キューが再び変更されるまでは、置き換えを取り消せます。",
        equalizerControl: "音響設定を変更します（equalizer.control）。モジュールはプリセットを切り替えたり、独自のイコライザーカーブを適用したりできます。保存済みのカスタム設定は上書きされず、「オーディオ効果」でいつでも元に戻せます。",
        renderQuality: "歌詞キャンバスの描画品質を変更します（visualizer.renderQuality）。「パフォーマンスとアニメーション」の解像度とアンチエイリアスが変更され、CanvasやWebGLの歌詞スタイルに反映されます。個別のスタイル設定は変更されず、同じ画面でいつでも元に戻せます。",
        visualizerMode: "歌詞アニメーションのスタイルを変更します（visualizer.mode）。再生画面での切り替えと同様に、曲ごとにランダム表示する設定はオフになります。再生画面でいつでも元に戻せます。",
        visualizerTuning: "歌詞スタイルの設定を変更します（visualizer.tuning）。組み込みスタイルのカメラ、動き、装飾などを変更できます。解像度などの画質設定は変更されず、スタイル設定でいつでも元に戻せます。",
        visualizerScene: '再生画面のシーンを変更または解除します。画質、設定、座席表は変わりません。パネルから元に戻せます。',
        visualizerBeatEffects: "スマートビートの効果を変更します（visualizer.beatEffects）。各歌詞スタイルの効果のオン・オフや強さを変更できます。モード本体（オフ／解析済みのみ／オン）はご自身で選択できます。「オン」の場合、モジュールが有効にした効果に必要な未解析の楽曲がGPUで解析されます。ドラムの打音に反応する効果ではドラム音を分離します。",
        visualizerBackground: "再生画面の背景を切り替えます（visualizer.background）。背景設定画面での切り替えと同じです。各背景の画像や設定は変更されず、再生画面でいつでも元に戻せます。",
        visualizerAnimationIntensity: "アニメーションの強さを変更します（visualizer.animationIntensity）。再生画面で調整する場合と同様に、歌詞と背景の動きの強さを変更できます。いつでも元に戻せます。",
        themeWrite: "楽曲のテーマにモジュール独自のテーマを重ねます（theme.write）。再生画面の配色が変わりますが、保存済みのテーマは変更されません。別のテーマを選ぶと解除され、再生画面からいつでも解除できます。",
        location: "インストール先：",
        fingerprint: "コンテンツのフィンガープリント：",
        client: "画面表示用コード：",
        noClient: "画面表示用コード：なし",
        experimental: "使用する実験的API：",
        embedOrigins: "埋め込み可能な外部ページ：",
        folia: "必要なFoliaのバージョン：",
        verifiedRisk: "このモジュールには有効なFolium公式署名があり、審査後、署名時点から内容が変更されていません。有効にすると、引き続きアプリのすべての権限で動作します。",
        signatureVerified: (key) => `署名：公式確認済み（${key}）`,
        betaRisk: "先行テスト版です。セキュリティ審査のみ完了しており、一部またはすべての機能が動作しない可能性があります。有効にすると、アプリのすべての権限で動作します。",
        signatureBeta: (key) => `署名：先行テスト版（${key}）`,
        signatureUnsigned: "署名：なし（Foliumの審査を受けていない第三者のモジュール）",
        signatureInvalid: (reason) => `署名：不一致（${reason}）。署名後に内容が変更されたか、署名が無効です。この署名を審査済みの根拠にはできません。`,
        rebind: "今回の確認は現在のファイルにのみ適用されます。コードが変更された場合は、再確認が必要です。",
        devSource: "開発モード：このモジュールはソースツリーの mods/ にあり、確認後にファイルを編集しても承認は取り消されません。インストール版とユーザー用モジュールフォルダーにはこの例外はありません。",
        sourceIntro: (sources) => `このモジュールが提供する音源：${sources}。各サービスへのログイン状態を管理し、モジュールのネットワークおよびストレージ制限の対象外で、アプリと同時に起動します。`,
        takeover: (ids) => `このインストールに含まれない音源 ${ids} を引き継ぎ、既存のログインを使用します。再生キュー、履歴、プレイリスト内の該当曲も引き続きご利用いただけます。`,
        takeoverData: (items) => `引き継ぐ既存データ：${items}`,
        takeoverNative: (names) => `アプリ同梱版ではなく、モジュール独自のネイティブプログラムがコンピューター上で直接実行されます：${names}`,
        certificateExceptions: (hosts) => `証明書の検証を緩和するホスト：${hosts}`,
        lyricRelayHosts: (hosts) => `アプリが歌詞リクエストを中継するホスト：${hosts}`,
        selfSignedUserServers: (sources) => `ご自身で入力されたサーバー（ご自宅のNASなど）の自己署名証明書を受け入れる音源：${sources}`,
        overrideTitle: "内蔵モジュールを新しいバージョンに置き換える",
        overrideMessage: (name, id, version, builtinVersion) => `内蔵の「${name}」（${id}、バージョン${builtinVersion}）をバージョン${version}に置き換えますか？`,
        overrideDetail: "有効なFolium公式署名があり、アプリ同梱版より新しいモジュールです。確認すると内蔵版の代わりに動作し、ログインとデータを引き継ぎます。削除すると内蔵版に戻ります。有効な間はアプリのすべての権限で動作します。",
        overrideConfirm: "置き換える",
        clearTitle: "音源データを消去",
        clearMessage: (id) => `音源「${id}」のデータを消去しますか？`,
        clearDetail: "ログアウトし、以下のデータを削除します。削除したデータは復元できません。音源を無効にするだけではデータは削除されません。",
        clearConfirm: "消去する",
        enable: "それでも有効にする",
        communityTitle: "コミュニティモジュールを有効にする",
        communityMessage: "コミュニティモジュールのインストールと実行を許可しますか？",
        communityDetail: "コミュニティモジュールはFoliaの公式署名がない第三者のコードで、セキュリティ審査を受けていない場合があります。有効にするとZIPファイルやモジュールストアから任意のモジュールをインストールできます。確認済みのモジュールはすぐに実行され、ほかのモジュールは有効化前に個別の確認が必要です。有効なモジュールはアプリのすべての権限で動作します。",
        communityConfirm: "有効にする",
        rangeTitle: "対応バージョン範囲外のモジュールを試す",
        rangeMessage: (name, id) => `それでも「${name}」（${id}）の読み込みを試しますか？`,
        rangeBatchMessage: (count) => `対応バージョン範囲外のモジュール${count}個の読み込みを試しますか？`,
        rangeDetail: (range, version) => `作者が対応を宣言しているのはFolia ${range}です。現在は${version}です。動作する可能性はありますが、不具合や利用できない機能がある場合があります。問題はFoliaではなくモジュール作者へご報告ください。更新後は再確認が必要です。`,
        rangeFeedback: (url) => `問題の報告先：${url}`,
        rangeConfirm: "読み込みを試す",
        uninstallTitle: "モジュールをアンインストール",
        uninstallMessage: (name, id) => `「${name}」（${id}）をアンインストールしますか？`,
        uninstallDetail: "モジュールのフォルダーをごみ箱に移動します。モジュールが保存したデータは残ります。",
        uninstallOverride: "アンインストール後はアプリ同梱の内蔵版に戻ります。",
        uninstallConfirm: "アンインストール",
        cancel: "キャンセル",
    },
    ko: {
        title: "모듈 활성화",
        message: (name, id) => `‘${name}’(${id}) 모듈을 활성화하시겠습니까?`,
        risk: "모듈은 타사 코드입니다. 활성화하면 앱의 모든 권한으로 실행되어 파일을 읽고 쓰거나, 네트워크에 접속하거나, 모든 설정을 변경할 수 있습니다. 신뢰하시는 출처의 모듈만 활성화해 주세요.",
        permissions: "선언된 권한:",
        noPermissions: "선언된 권한: 없음",
        platformRead: (platforms) => `사용자 계정으로 서비스 데이터를 읽습니다(실험용 API platform.raw): ${platforms}. Folia에 로그인하신 계정으로 해당 서비스의 청취 기록 등을 읽을 수 있습니다.`,
        platformWrite: (platforms) => `사용자 계정으로 서비스 데이터를 변경합니다: ${platforms}. 해당 계정에서 좋아요, 재생 목록, 팔로우 등도 변경할 수 있습니다.`,
        queueReplace: "재생 대기열을 교체합니다(playback.queue). 전체 대기열이 한 번에 교체되고 개인 FM도 종료됩니다. Folia는 대기열을 교체한 모듈을 알려 드립니다. 대기열이 다시 변경되기 전까지 교체를 취소하실 수 있습니다.",
        equalizerControl: "음향 설정을 변경합니다(equalizer.control). 모듈에서 프리셋을 전환하거나 자체 이퀄라이저 곡선을 적용할 수 있습니다. 저장하신 사용자 설정은 덮어쓰지 않으며, 오디오 효과에서 언제든 복원하실 수 있습니다.",
        renderQuality: "가사 캔버스의 렌더링 품질을 변경합니다(visualizer.renderQuality). ‘성능 및 애니메이션’의 해상도와 안티앨리어싱이 변경되어 Canvas 또는 WebGL 가사 스타일에 반영됩니다. 개별 스타일의 설정은 그대로 유지되며 같은 화면에서 언제든 복원하실 수 있습니다.",
        visualizerMode: "가사 애니메이션 스타일을 전환합니다(visualizer.mode). 재생 화면에서 전환할 때와 마찬가지로 곡마다 무작위 가사 애니메이션을 적용하는 설정이 꺼집니다. 재생 화면에서 언제든 바꾸실 수 있습니다.",
        visualizerTuning: "가사 스타일의 설정을 변경합니다(visualizer.tuning). 기본 스타일의 카메라, 움직임, 장식 등을 바꿀 수 있습니다. 해상도 등 화질 설정은 변경되지 않으며 스타일 설정에서 언제든 복원하실 수 있습니다.",
        visualizerScene: '재생 장면을 변경하거나 끕니다. 화질과 설정, 좌석 배치는 그대로 유지되며 패널에서 다시 변경할 수 있습니다.',
        visualizerBeatEffects: "스마트 비트의 효과를 변경합니다(visualizer.beatEffects). 가사 스타일별 효과를 켜거나 끄고 강도를 조정할 수 있습니다. 모드 자체(끔, 분석된 곡만, 켬)는 사용자가 직접 선택합니다. ‘켬’ 상태에서 모듈이 효과를 활성화하면 GPU가 해당 효과에 필요한 미분석 곡을 분석합니다. 드럼 타격에 반응하는 효과는 드럼 소리를 분리합니다.",
        visualizerBackground: "재생 화면의 배경을 전환합니다(visualizer.background). 배경 선택 화면에서 전환할 때와 같습니다. 각 배경의 이미지나 옵션은 바뀌지 않으며 재생 화면에서 언제든 복원하실 수 있습니다.",
        visualizerAnimationIntensity: "애니메이션 강도를 변경합니다(visualizer.animationIntensity). 재생 화면에서 조정하는 것처럼 가사와 배경 움직임의 강도를 바꿀 수 있습니다. 언제든 복원하실 수 있습니다.",
        themeWrite: "곡의 테마 위에 모듈 자체 테마를 적용합니다(theme.write). 재생 화면의 색상은 바뀌지만 저장하신 테마는 변경되지 않습니다. 다른 테마를 선택하면 해제되며 재생 화면에서 언제든 제거하실 수 있습니다.",
        location: "설치 위치:",
        fingerprint: "콘텐츠 지문:",
        client: "화면 표시 코드:",
        noClient: "화면 표시 코드: 없음",
        experimental: "사용하는 실험용 API:",
        embedOrigins: "포함할 수 있는 외부 페이지:",
        folia: "필요한 Folia 버전:",
        verifiedRisk: "이 모듈에는 유효한 Folium 공식 서명이 있습니다. 검토를 받았으며 서명한 이후 변경되지 않았습니다. 활성화하면 앱의 모든 권한으로 실행됩니다.",
        signatureVerified: (key) => `서명: 공식 확인됨(${key})`,
        betaRisk: "시험판입니다. 보안 검토만 통과했으며 기능이 불완전하거나 작동하지 않을 수 있습니다. 활성화하면 앱의 모든 권한으로 실행됩니다.",
        signatureBeta: (key) => `서명: 시험판(${key})`,
        signatureUnsigned: "서명: 없음(Folium의 검토를 받지 않은 타사 모듈)",
        signatureInvalid: (reason) => `서명: 불일치(${reason}). 서명 이후 내용이 변경되었거나 서명이 유효하지 않아 검토를 입증할 수 없습니다.`,
        rebind: "이번 확인은 현재 파일에만 적용됩니다. 모듈 코드가 변경되면 다시 확인해 주셔야 합니다.",
        devSource: "개발 모드: 이 모듈은 소스 트리의 mods/ 디렉터리에 있어 확인 후 파일을 수정해도 승인이 취소되지 않습니다. 설치 버전과 사용자 모듈 디렉터리에는 이 예외가 적용되지 않습니다.",
        sourceIntro: (sources) => `이 모듈이 제공하는 음악 서비스: ${sources}. 해당 서비스의 로그인 상태를 관리하며, 모듈의 네트워크 및 저장 공간 제한을 적용받지 않고 앱과 함께 시작됩니다.`,
        takeover: (ids) => `현재 설치에 포함되지 않은 음악 서비스 ${ids}을(를) 인계받아 기존 로그인 상태를 사용합니다. 대기열, 기록, 재생 목록의 해당 곡도 계속 이용하실 수 있습니다.`,
        takeoverData: (items) => `인계받는 기존 데이터: ${items}`,
        takeoverNative: (names) => `앱에 포함된 프로그램이 아닌 모듈 자체 네이티브 프로그램이 컴퓨터에서 직접 실행됩니다: ${names}`,
        certificateExceptions: (hosts) => `인증서 검사 기준을 완화하는 호스트: ${hosts}`,
        lyricRelayHosts: (hosts) => `앱이 가사 요청을 중계하는 호스트: ${hosts}`,
        selfSignedUserServers: (sources) => `직접 입력하신 서버(예: 가정용 NAS)의 자체 서명 인증서를 허용하는 음악 서비스: ${sources}`,
        overrideTitle: "내장 모듈을 새 버전으로 교체",
        overrideMessage: (name, id, version, builtinVersion) => `내장 모듈 ‘${name}’(${id}, 버전 ${builtinVersion})을(를) 버전 ${version}(으)로 교체하시겠습니까?`,
        overrideDetail: "유효한 Folium 공식 서명이 있으며, 앱에 포함된 내장 버전보다 최신입니다. 확인하면 내장 버전 대신 실행되고 로그인과 데이터는 유지됩니다. 삭제하면 내장 버전으로 돌아갑니다. 활성화된 동안에는 앱의 모든 권한으로 실행됩니다.",
        overrideConfirm: "교체",
        clearTitle: "음악 서비스 데이터 지우기",
        clearMessage: (id) => `음악 서비스 ‘${id}’의 데이터를 지우시겠습니까?`,
        clearDetail: "로그아웃되고 아래 데이터가 삭제됩니다. 삭제한 데이터는 복원할 수 없습니다. 서비스를 비활성화하는 것만으로는 데이터가 삭제되지 않습니다.",
        clearConfirm: "지우기",
        enable: "그래도 활성화",
        communityTitle: "커뮤니티 모듈 활성화",
        communityMessage: "커뮤니티 모듈의 설치와 실행을 허용하시겠습니까?",
        communityDetail: "커뮤니티 모듈은 Folia 공식 서명이 없는 타사 코드로, 보안 검토를 받지 않았을 수 있습니다. 허용하면 ZIP 파일이나 모듈 마켓에서 모든 모듈을 설치하실 수 있습니다. 이전에 확인하신 모듈은 즉시 실행되며, 나머지 모듈은 활성화 전에 개별 확인이 필요합니다. 활성화된 모듈은 앱의 모든 권한으로 실행됩니다.",
        communityConfirm: "활성화",
        rangeTitle: "지원 버전 범위를 벗어난 모듈 불러오기",
        rangeMessage: (name, id) => `그래도 ‘${name}’(${id}) 모듈을 불러오시겠습니까?`,
        rangeBatchMessage: (count) => `지원 버전 범위를 벗어난 모듈 ${count}개를 불러오시겠습니까?`,
        rangeDetail: (range, version) => `제작자가 명시한 지원 범위는 Folia ${range}이며 현재 버전은 ${version}입니다. 작동할 수도 있지만 오류가 발생하거나 일부 기능이 작동하지 않을 수 있습니다. 문제는 Folia가 아닌 모듈 제작자에게 알려 주세요. 업데이트 후에는 다시 확인해 주셔야 합니다.`,
        rangeFeedback: (url) => `문제 신고: ${url}`,
        rangeConfirm: "불러오기 시도",
        uninstallTitle: "모듈 제거",
        uninstallMessage: (name, id) => `‘${name}’(${id}) 모듈을 제거하시겠습니까?`,
        uninstallDetail: "모듈 폴더가 휴지통으로 이동합니다. 모듈이 저장한 데이터는 유지됩니다.",
        uninstallOverride: "제거 후에는 앱에 포함된 내장 버전으로 돌아갑니다.",
        uninstallConfirm: "제거",
        cancel: "취소",
    },
};

/*
 * `app` is Electron's. The rest is the loader's: `store` is where approvals
 * are kept (`enabledKey(modId)` names one mod's record in it),
 * `getMainWindowSafe` gives the window the dialog belongs to, and
 * `getLocaleKey` the language to ask in.
 */
const createModApproval = ({ app, store, enabledKey, getMainWindowSafe, getLocaleKey }) => {
    // Folium 2.0 (plan §5.1): a built-in mod's switch and the one confirmation of an override copy, apart
    // from the digest-bound approvals of every other mod (`enabledKey`), so a same-id copy in a user folder
    // never shares a record with the built-in one.
    const builtinKey = (modId) => `${String(enabledKey(modId)).replace(/\.enabled\./, '.builtin.')}`;
    const overrideKey = (modId) => `${String(enabledKey(modId)).replace(/\.enabled\./, '.override.')}`;

    const resolveDialogLocale = () => {
        try {
            const key = typeof getLocaleKey === 'function' ? getLocaleKey() : null;
            return TRUST_DIALOG_LOCALE[key] ?? TRUST_DIALOG_LOCALE.en;
        } catch {
            return TRUST_DIALOG_LOCALE.en;
        }
    };

    /*
     * Persisted trust record: `{ enabled, digest }`. Anything that is not an
     * object (nothing yet, or a value of another shape) reads as no record: the
     * mod stays off until the user confirms it.
     */
    const readTrust = (modId) => {
        try {
            const stored = store.get(enabledKey(modId));
            if (!stored || typeof stored !== 'object') {
                return null;
            }
            return {
                enabled: Boolean(stored.enabled),
                digest: typeof stored.digest === 'string' ? stored.digest : null,
            };
        } catch {
            return null;
        }
    };

    const writeTrust = (modId, enabled, digest) => {
        try {
            store.set(enabledKey(modId), {
                enabled: Boolean(enabled),
                digest: enabled ? digest : null,
                confirmedAt: enabled ? new Date().toISOString() : null,
            });
        } catch {
            // Persistence is best-effort; in-memory state still applies.
        }
    };

    /*
     * A built-in mod is on unless switched off: no record reads as enabled, and nothing about it is bound
     * to a digest (plan §5.1, `approval.cjs:248-279` in §5.4).
     */
    const readBuiltinEnabled = (modId) => {
        try {
            const stored = store.get(builtinKey(modId));
            return !(stored && typeof stored === 'object' && stored.enabled === false);
        } catch {
            return true;
        }
    };

    const writeBuiltinEnabled = (modId, enabled) => {
        try {
            store.set(builtinKey(modId), { enabled: Boolean(enabled), changedAt: new Date().toISOString() });
        } catch {
            // Persistence is best-effort; in-memory state still applies.
        }
    };

    /* Whether the user confirmed this copy (by its digest) as the override of a built-in mod. */
    const isOverrideConfirmed = (modId, digest) => {
        try {
            const stored = store.get(overrideKey(modId));
            return Boolean(digest && stored && typeof stored === 'object' && stored.digest === digest);
        } catch {
            return false;
        }
    };

    // A null `digest` takes the confirmation back (uninstalling the override copy).
    const writeOverrideApproval = (modId, digest) => {
        try {
            store.set(overrideKey(modId), digest ? { digest, confirmedAt: new Date().toISOString() } : null);
        } catch {
            // Best-effort, as above.
        }
    };

    /*
     * A mod whose `folia` range only ran out above (manifest.cjs classifyHostRange 'expired'), loaded anyway
     * because the user said so. Bound to the files like an approval: an update has to be confirmed again.
     */
    const rangeKey = (modId) => `${String(enabledKey(modId)).replace(/\.enabled\./, '.range.')}`;

    const isRangeOverrideConfirmed = (modId, digest) => {
        try {
            const stored = store.get(rangeKey(modId));
            return Boolean(digest && stored && typeof stored === 'object' && stored.digest === digest);
        } catch {
            return false;
        }
    };

    // A null `digest` takes the permission back (a record that is not an object reads as none).
    const writeRangeOverride = (modId, digest) => {
        try {
            store.set(rangeKey(modId), digest ? { digest, confirmedAt: new Date().toISOString() } : null);
        } catch {
            // Best-effort, as above.
        }
    };

    /*
     * Development exemption. In an unpackaged build (npm run dev:electron) a mod
     * in the repository's own mods/ directory, the developer's source tree,
     * keeps its approval when its files change: the first enable is still
     * confirmed, later edits rebind the approval to the new bytes instead of
     * revoking it. Mods under userData or resources never qualify: that is where
     * files arrive from elsewhere, which is what binding trust to bytes guards
     * against. A packaged app never scans the repository directory at all.
     */
    const isDevSourceMod = (dirPath) => {
        if (app.isPackaged || typeof dirPath !== 'string') {
            return false;
        }
        const relative = path.relative(path.join(app.getAppPath(), 'mods'), dirPath);
        return relative !== '' && !relative.startsWith('..') && !path.isAbsolute(relative);
    };

    /*
     * Decides whether a discovered mod may run. Trust is granted to bytes, not
     * to a mod id: when the digest moved (an upgrade dropped in over the old
     * copy, or an edited file) the approval is revoked on the spot and the mod
     * stays off until the user confirms the new code. The one exception is a
     * development source mod (isDevSourceMod) that was already confirmed: its
     * approval follows the edit.
     */
    const resolveTrust = (modId, digest, { devSource = false } = {}) => {
        const stored = readTrust(modId);
        if (!stored || !stored.enabled) {
            return { enabled: false, trustStale: false };
        }
        if (!digest || stored.digest !== digest) {
            if (devSource && digest && stored.digest) {
                writeTrust(modId, true, digest);
                console.info(`[ModSystem] ${modId}: files changed in the development source tree; approval kept`);
                return { enabled: true, trustStale: false };
            }
            writeTrust(modId, false, null);
            return { enabled: false, trustStale: true };
        }
        return { enabled: true, trustStale: false };
    };

    /*
     * The enable confirmation. Native and main-process owned on purpose: a
     * loaded mod's client code shares the renderer with the app UI, so a dialog
     * drawn there could be spoofed or dismissed by mod code. This one cannot,
     * and it is the only path that writes an "enabled" trust record.
     */
    /*
     * The extra lines of a source mod (plan §5.2 and §5.1): what it provides, what it keeps; for a takeover,
     * each source id it takes over and the old data it will use. `sources` are the resolved ones
     * (sourceOwnership.cjs).
     */
    const sourceLines = (locale, manifest, sources, dirPath = null) => {
        if (!Array.isArray(manifest.sources) || manifest.sources.length === 0) return [];
        const nameOf = (entry) => (typeof entry.name === 'string' ? entry.name : entry.name?.en ?? Object.values(entry.name ?? {})[0] ?? entry.id);
        const described = manifest.sources.map((entry) => {
            const resolved = (sources ?? []).find((source) => source.localId === entry.id);
            return `${nameOf(entry)} (${resolved?.sourceId ?? entry.id})`;
        });
        const lines = [locale.sourceIntro(described.join(', '))];
        const takeovers = (sources ?? []).filter((source) => source.takeover);
        if (takeovers.length > 0) {
            lines.push(locale.takeover(takeovers.map((source) => source.sourceId).join(', ')));
            const data = takeovers.flatMap((source) => [
                ...source.legacy.storeKeys,
                ...source.legacy.partitions.map((partition) => `partition ${partition}`),
                ...source.legacy.userDataDirs.map((folder) => `userData/${folder}`),
                ...(source.legacy.cacheDirs ?? []).map((folder) => `cache/${folder}`),
            ]);
            if (data.length > 0) lines.push(locale.takeoverData(data.join(', ')));
            // Its own native files: the names it may resolve that resolve in its folder on this system (nativeFiles.cjs
            // resolveModNativeFile, as api.native will). Without the folder to look in, every name it may resolve.
            const ownNative = [...new Set(takeovers.flatMap((source) => source.legacy.ownNative ?? []))]
                .filter((name) => !dirPath || Boolean(resolveModNativeFile(name, dirPath, { platform: process.platform, arch: process.arch, fs }).path));
            if (ownNative.length > 0) lines.push(locale.takeoverNative(ownNative.join(', ')));
        }
        const hosts = (field) => [...new Set(manifest.sources.flatMap((entry) => entry[field] ?? []))];
        if (hosts('certificateExceptions').length > 0) lines.push(locale.certificateExceptions(hosts('certificateExceptions').join(', ')));
        if (hosts('lyricRelayHosts').length > 0) lines.push(locale.lyricRelayHosts(hosts('lyricRelayHosts').join(', ')));
        // A source that connects to a server the user enters (a NAS at home) and accepts its self-signed certificate
        // (`sources[].selfSignedUserServers`): its main entry makes those requests itself, so this is what it says it does.
        const selfSigned = manifest.sources.filter((entry) => entry.selfSignedUserServers === true).map((entry) => nameOf(entry));
        if (selfSigned.length > 0) lines.push(locale.selfSignedUserServers(selfSigned.join(', ')));
        return lines;
    };

    const showDialog = async (options) => {
        const win = getMainWindowSafe();
        const result = win && !win.isDestroyed()
            ? await dialog.showMessageBox(win, options)
            : await dialog.showMessageBox(options);
        return result.response === 1;
    };

    /*
     * The one confirmation of an override copy (plan §5.1): a signed, newer copy of a built-in mod. The label
     * line says the signature as it is.
     */
    const confirmOverride = async (runtime, digest, signature, builtinVersion) => {
        const locale = resolveDialogLocale();
        const keyText = signature.keyLabel ? `${signature.keyLabel}, ${signature.keyId}` : signature.keyId;
        return showDialog({
            type: 'warning',
            title: locale.overrideTitle,
            message: locale.overrideMessage(runtime.manifest.name, runtime.manifest.id, runtime.manifest.version, builtinVersion ?? '-'),
            detail: [
                locale.overrideDetail,
                '',
                locale.signatureVerified(keyText),
                ...sourceLines(locale, runtime.manifest, runtime.source?.sources, runtime.dirPath),
                `${locale.location}${runtime.dirPath ?? '-'}`,
                `${locale.fingerprint}${shortDigest(digest)}`,
                '',
                locale.rebind,
            ].join('\n'),
            buttons: [locale.cancel, locale.overrideConfirm],
            defaultId: 0,
            cancelId: 0,
            noLink: true,
        });
    };

    /*
     * "Clear data" of a source (plan §5.3): what goes is listed, and the main process asks, so page code cannot
     * clear a sign-in on its own. `items` is describeSourceData's answer.
     */
    const confirmClearSourceData = async (sourceId, items) => {
        const locale = resolveDialogLocale();
        const lines = [
            ...items.storeKeys,
            ...items.partitions.map((partition) => `partition ${partition}`),
            ...items.userDataDirs,
            ...(items.cacheDirs ?? []),
            items.modData,
            items.modCache,
            ...items.pageStorePrefixes.map((prefix) => `${prefix}*`),
        ];
        return showDialog({
            type: 'warning',
            title: locale.clearTitle,
            message: locale.clearMessage(sourceId),
            detail: [locale.clearDetail, '', ...lines].join('\n'),
            buttons: [locale.cancel, locale.clearConfirm],
            defaultId: 0,
            cancelId: 0,
            noLink: true,
        });
    };

    /*
     * The one confirmation before community mods are allowed (communityMods.cjs): what they are and what an enabled
     * one can do. Each mod is still confirmed on its own (confirmEnableMod) before it runs.
     */
    const confirmCommunityMods = async () => {
        const locale = resolveDialogLocale();
        return showDialog({
            type: 'warning',
            title: locale.communityTitle,
            message: locale.communityMessage,
            detail: locale.communityDetail,
            buttons: [locale.cancel, locale.communityConfirm],
            defaultId: 0,
            cancelId: 0,
            noLink: true,
        });
    };

    /*
     * Loading mods whose `folia` range ran out above anyway (B4 of the Folium 2 market plan). `entries` are
     * `{ name, id, range, feedbackUrl }`; one dialog for one mod or for a batch.
     */
    const confirmRangeOverride = async (entries, hostVersion) => {
        const locale = resolveDialogLocale();
        const list = Array.isArray(entries) ? entries : [];
        if (list.length === 0) return false;
        const first = list[0];
        const lines = list.length === 1
            ? [
                locale.rangeDetail(first.range ?? '-', hostVersion),
                ...(first.feedbackUrl ? ['', locale.rangeFeedback(first.feedbackUrl)] : []),
            ]
            : [
                locale.rangeDetail(list.map((entry) => entry.range).filter(Boolean).filter((range, index, all) => all.indexOf(range) === index).join(' / ') || '-', hostVersion),
                '',
                ...list.map((entry) => `${entry.name} (${entry.id})${entry.range ? `: ${entry.range}` : ''}`),
            ];
        return showDialog({
            type: 'warning',
            title: locale.rangeTitle,
            message: list.length === 1 ? locale.rangeMessage(first.name, first.id) : locale.rangeBatchMessage(String(list.length)),
            detail: lines.join('\n'),
            buttons: [locale.cancel, locale.rangeConfirm],
            defaultId: 0,
            cancelId: 0,
            noLink: true,
        });
    };

    /* Uninstalling a mod from the user's folder; `restoresBuiltin` when a built-in copy of the same id runs again. */
    const confirmUninstall = async (runtime, { restoresBuiltin = false } = {}) => {
        const locale = resolveDialogLocale();
        return showDialog({
            type: 'question',
            title: locale.uninstallTitle,
            message: locale.uninstallMessage(runtime.manifest.name, runtime.manifest.id),
            detail: [
                locale.uninstallDetail,
                ...(restoresBuiltin ? [locale.uninstallOverride] : []),
                `${locale.location}${runtime.dirPath ?? '-'}`,
            ].join('\n'),
            buttons: [locale.cancel, locale.uninstallConfirm],
            defaultId: 0,
            cancelId: 0,
            noLink: true,
        });
    };

    /*
     * `rangeExpired` ({ range, hostVersion, feedbackUrl }): the mod's `folia` range ran out above, and this
     * confirmation also lets it load anyway (the caller records that with the trust).
     */
    const confirmEnableMod = async (runtime, digest, signature, { rangeExpired = null } = {}) => {
        const locale = resolveDialogLocale();
        const keyText = signature.keyLabel ? `${signature.keyLabel}, ${signature.keyId}` : signature.keyId;
        const signatureLine = signature.status === 'verified'
            ? locale.signatureVerified(keyText)
            : signature.status === 'beta'
                ? locale.signatureBeta(keyText)
                : signature.status === 'invalid'
                    ? locale.signatureInvalid(signature.reason ?? 'invalid')
                    : locale.signatureUnsigned;
        const permissions = Array.isArray(runtime.manifest.permissions) ? runtime.manifest.permissions : [];
        const { client, experimental = [], embedOrigins = [], folia } = runtime.manifest;
        // Folium 1.7: the platforms the mod may call as the user (platform.<id>.read / .write), said in words.
        const platformsWith = (access) => permissions
            .map((permission) => /^platform\.([^.]+)\.(read|write)$/.exec(String(permission)))
            .filter((match) => match && match[2] === access)
            .map((match) => match[1]);
        const readPlatforms = platformsWith('read');
        const writePlatforms = platformsWith('write');
        const detail = [
            signature.status === 'verified' ? locale.verifiedRisk : signature.status === 'beta' ? locale.betaRisk : locale.risk,
            ...(rangeExpired ? ['', locale.rangeDetail(rangeExpired.range ?? '-', rangeExpired.hostVersion ?? '-')] : []),
            ...(rangeExpired?.feedbackUrl ? [locale.rangeFeedback(rangeExpired.feedbackUrl)] : []),
            '',
            signatureLine,
            permissions.length > 0 ? `${locale.permissions}${permissions.join(', ')}` : locale.noPermissions,
            ...(readPlatforms.length > 0 ? [locale.platformRead(readPlatforms.join(', '))] : []),
            ...(writePlatforms.length > 0 ? [locale.platformWrite(writePlatforms.join(', '))] : []),
            ...(permissions.includes('playback.queue') ? [locale.queueReplace] : []),
            ...(permissions.includes('equalizer.control') ? [locale.equalizerControl] : []),
            ...(permissions.includes('visualizer.renderQuality') ? [locale.renderQuality] : []),
            ...(permissions.includes('visualizer.mode') ? [locale.visualizerMode] : []),
            ...(permissions.includes('visualizer.tuning') ? [locale.visualizerTuning] : []),
            ...(permissions.includes('visualizer.beatEffects') ? [locale.visualizerBeatEffects] : []),
            ...(permissions.includes('visualizer.background') ? [locale.visualizerBackground] : []),
            ...(permissions.includes('visualizer.animationIntensity') ? [locale.visualizerAnimationIntensity] : []),
            ...(permissions.includes('visualizer.scene') ? [locale.visualizerScene] : []),
            ...(permissions.includes('theme.write') ? [locale.themeWrite] : []),
            client ? `${locale.client}${client}` : locale.noClient,
            ...(experimental.length > 0 ? [`${locale.experimental}${experimental.join(', ')}`] : []),
            ...(embedOrigins.length > 0 ? [`${locale.embedOrigins}${embedOrigins.join(', ')}`] : []),
            ...(folia ? [`${locale.folia}${folia}`] : []),
            ...sourceLines(locale, runtime.manifest, runtime.source?.sources, runtime.dirPath),
            `${locale.location}${runtime.dirPath ?? '-'}`,
            `${locale.fingerprint}${shortDigest(digest)}`,
            '',
            isDevSourceMod(runtime.dirPath) ? locale.devSource : locale.rebind,
        ].join('\n');
        const options = {
            type: 'warning',
            title: locale.title,
            message: locale.message(runtime.manifest.name, runtime.manifest.id),
            detail,
            buttons: [locale.cancel, locale.enable],
            // Cancel is the default so an accidental Enter never enables a mod.
            defaultId: 0,
            cancelId: 0,
            noLink: true,
        };
        const win = getMainWindowSafe();
        const result = win && !win.isDestroyed()
            ? await dialog.showMessageBox(win, options)
            : await dialog.showMessageBox(options);
        return result.response === 1;
    };

    return {
        writeTrust,
        isDevSourceMod,
        resolveTrust,
        confirmEnableMod,
        readBuiltinEnabled,
        writeBuiltinEnabled,
        isOverrideConfirmed,
        writeOverrideApproval,
        confirmOverride,
        confirmClearSourceData,
        confirmCommunityMods,
        isRangeOverrideConfirmed,
        writeRangeOverride,
        confirmRangeOverride,
        confirmUninstall,
    };
};

module.exports = { createModApproval, TRUST_DIALOG_LOCALE };
