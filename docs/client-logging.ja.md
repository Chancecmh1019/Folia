# クライアントログ

[繁體中文](client-logging.md) · [English](client-logging.en.md) · **日本語** · [한국어](client-logging.ko.md)

## 表示・絞り込み・保存

設定の「開発者」を開くか、プレーヤーで Alt+Shift+D を押して Console を選びます。どちらも同じ記録スイッチを使い、無効にするとパネルへの記録とデスクトップの実行ログの書き込みが停止します。パネルはメモリに最近の 1,000 件を保持し、終了したセッションの内容は取り出せません。デスクトップの `logs/runtime/` への保存は既定で無効です。パネルを消去しても保存済みファイルは削除されません。

パネルを消去して問題を一度再現し、検索、レベル、またはモジュールで絞り込みます。関連箇所だけをコピーしてください。選択がない場合、コピー対象は現在表示中の行のみです。ミュートしたモジュールとレベルは保持されます。

## 共有前の確認

パネルに転送されるデスクトップのメインプロセスの行と実行ログファイルでは、一部の認識可能な Cookie の値がマスクされます。認証情報、URL、個人情報をすべて取り除く機能ではなく、レンダラーがパネル用に直接収集した内容には適用されません。公開前に Cookie、Authorization ヘッダー、トークン、API キー、内部ネットワークのアドレス、メール、非公開のファイルパスや共有 URL を除いてください。エラーの種類、発生源、時刻、再現手順は残します。

## 開発時の記録ルール

`console.log`、`info`、`warn`、`error`、`debug` を直接使います。行頭に空白のない、一貫した `[Module]` タグを付けます。画面の描画ごとに繰り返すのではなく、判断、結果、所要時間を記録します。認証情報を出力してマスク処理に任せないでください。

```js
console.info('[Audio] Playback initialization completed', { elapsedMs: 42 });
```

メインプロセスの転送は記録機能の初期化後に始まり、新しいウィンドウには先行する最大 300 件が届きます。初期化前に `console.log` の参照を保持せず、必要な時点で呼び出してください。レンダラーも記録開始後のウィンドウエラーと未処理の Promise 拒否を記録します。

## 実装参照

- [`consoleLogBuffer.ts`](../src/utils/consoleLogBuffer.ts)
- [`consoleLogFilters.ts`](../src/utils/consoleLogFilters.ts)
- [`ConsoleLogPanel.tsx`](../src/components/shared/ConsoleLogPanel.tsx)
- [`debugHost.cjs`](../electron/debug/debugHost.cjs)
