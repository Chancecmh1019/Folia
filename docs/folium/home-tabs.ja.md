# Folium のホームタブを開発する

[繁體中文](home-tabs.md) · [English](home-tabs.en.md) · **日本語** · [한국어](home-tabs.ko.md)

## 登録と表示

`folium.registries.homeTabs` でページを登録します。Grid と Bravais では既定タブの後ろに追加されます。TUI に入口はありませんが `folium.ui.openHomeTab` で表示できます。自分のモジュールで登録中のローカル ID を指定してください。名前空間はホストが付けます。`order` の既定値は 500 で、同じ値は ID 順です。既定タブの順序は変わりません。以下の開発例は有効化直後に開きますが、配布するモジュールではコマンドや利用者の操作から開くこともできます。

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

## コンテナと画面遷移

ページは独立した ShadowRoot に描画されます。ホストが用意した領域内でスクロールを設定し、必要に応じて `min-width: 0` や `min-height: 0` を指定してください。テーマは `--folium-*` の変数または `ctx.getTheme()` と `ctx.onChange()` で参照できます。言語を変えると新しい `ctx.locale` で再マウントされます。タイトルバーのドラッグ用に 32px が確保されます。

表示中も既定のホームはマウントされたままですが、操作はできません。このページはホームのコレクションやカタログより手前、ログイン画面より奥に表示されます。コレクションを明示的に開くと閉じますが、履歴からの復元では閉じません。使用できない既定タブを選んでも閉じません。アカウントや音源に応じた登録と解除はモジュール側で管理します。

## キーボードとフォーカス

開くとヘッダーの対応タブにフォーカスが移り、Tab で内容に入ります。設定やコマンドパレットがフォーカスを保持している間は待機します。最後の操作要素の次は「戻る」ボタンで、そこから Shift+Tab で末尾に戻れます。open ShadowRoot と slot は探索しますが、closed ShadowRoot と iframe の内部は対象外です。閉じるときはフォーカスがページ内にあるか消失した場合に限り、開いた要素に戻します。

Grid ではページ表示中は Tab でホームのタブを切り替えません。Bravais では F6 と Shift+F6 で利用可能な既定タブと追加タブを巡回しますが、モジュールの入力欄では入力を優先します。Shift や Alt を付けない Ctrl+K（macOS は Cmd+K）はコマンドパレットを開きます。`preventDefault()` 済みの Tab と F6 はホストが処理しません。

## アンマウントと確認

ページを離れると `mount` が返した解放関数が呼ばれます。再生画面などでホームが隠れる場合もアンマウントされ、戻ったとき開いたままなら再マウントされます。表示中の登録を解除するかモジュールを無効にすると既定ホームに戻ります。古いハンドルで同じ ID の新しい登録は解除できません。エクスポートウィンドウでは登録されず、開くと `ui-unavailable-in-export-context` が報告されます。

[オフラインのホームサンプル](../../dev/folium/sample-home-tab/README.md)でフォーカスや解放、入口の削除を確認できます。[再生操作サンプル](../../dev/folium/sample-playback-console/README.md)では音量、リピート、キューを操作できます。いずれも未署名で、既定のモジュールフォルダから自動的には読み込まれません。
