# Folia v0.0.1-dev.7

Folia v0.0.1-dev.6 から v0.0.1-dev.7 への変更点。

- 配布チャンネル：Dev（プレリリース）
- [v0.0.1-dev.6 からの差分](https://github.com/Chancecmh1019/Folia/compare/v0.0.1-dev.6...v0.0.1-dev.7)

## 機能

- `feat(director):` Render five lyric compositions on the shared Pixi stage
  Director は共通の Pixi ステージで再生位置とサビ区間に沿って5つの歌詞構図を描画します。拍に合わせたカットは任意で、全テンプレートは未実装です。
- `feat(visualizer):` Draw sung characters in stroke order
  対応する歌詞シーンで、ひらがなを含む CJK 文字を筆順どおりに描画できます。表示するウェイト別に筆画を計算・キャッシュし、描画中の行のタイミングを維持します。
- `feat(visualizer):` Add daylight and snowy views to Nebbia
  Nebbia に昼と雪の街を追加し、窓の外とガラスを個別に選べます。雪の街では分離音源の解析があると、雪とバスの揺れが歌声とキックにそれぞれ反応します。
- `feat(library):` Improve local cover matching
  カバーがない曲にはローカルアルバムのカバーを使用できます。一括照合では一致する版のオンラインカバーへの差し替えや、アーティストが異なる候補の確認ができます。音声ファイルのタグは変更しません。
- `feat(library):` Choose the wide Bravais home info strip
  Bravais ホームの情報欄を、横向きの欄には影響させず、広い画面で2列表示と細い背表紙表示の間で切り替えられます。
- `feat(windows):` Register Windows media controls from Folia
  Windows 版では Chromium の代わりに Folia がメディアコントロールを登録するよう設定でき、カバーの解像度も選べます。再起動後に適用されます。
- `feat(spotify):` Add opt-in Spotify Connect controls
  デスクトップの Spotify Connect は既定で無効です。デバイス間の引き継ぎ、リモートキューやプレイリスト操作、音量と状態の同期に対応し、プロキシとタイムアウト、再試行間隔を考慮します。実アカウントでの互換性は未検証です。
- `feat(folium):` Expand source and scene capabilities in Folium 2.5
  Folium 2.5 ではモジュールが保存済み解析とリアルタイムの測定値を読み取り、シーンを列挙し、許可があれば切り替えられます。音源ごとのログインフォームと再生カバー URL にも対応します。

## 修正

- `fix(language):` Follow the system language and preserve original track text
  初回はシステム言語に従い、手動設定を優先します。リモート操作、メディア情報、ステージ、Discord、OBS の表示を繁体字に変換しても、元のデータや検索キーは変えません。曲ごとに元の表記も保持できます。
- `fix(library):` Keep filtered views distinct from the playback queue
  絞り込んだ一覧で曲を選んでも、既定ではコレクション全体を再生します。表示中の曲だけを追加する設定もあり、全曲再生、シャッフル、一括追加は絞り込みに従います。
- `fix(ytm):` Remove the extra link from private-upload playback
  非公開アップロードには従来の Folia の再生操作を使い、別のプレーヤーへのリンクを表示しません。実アカウントでの再生とデスクトップ版更新は未検証です。
- `fix(ytm):` Distinguish unknown sign-in signals after restart
  秘匿情報を除いた API の観測結果を再起動後も保持し、取得できないブラウザー信号は不明として扱います。診断の改善であり、セッション更新方式は変更していません。
- `fix(lyrics):` Handle additional LRC timestamps and embedded SYLT
  LRC の秒のみの時刻や二重括弧、行頭に連続する時刻を正規化します。更新したメタデータ読み取り機能で、埋め込み SYLT の単語を歌詞行にまとめます。
- `fix(wallpaper):` Allow text entry in wallpaper mode
  壁紙モードでは別の入力ウィンドウを使って入力内容を元の欄に渡し、壁紙のメイン画面をロックしません。
- `fix(updater):` Discard stale Windows differential update maps
  Windows インストーラーに一致しない差分更新用のキャッシュを破棄し、更新の診断は専用ログに記録します。
- `fix(build):` Restore four-language coverage after upstream integration
  繁体字中国語、日本語、韓国語の不足項目を補い、旧モジュールのラベルとローカルライブラリガイドを修正しました。検証基準は変更していません。

## 対応範囲

- `scope(release):` Keep platform and account limits explicit
  Windows x64、macOS Apple silicon、Linux x64、Web が対象です。YouTube Music のゲスト再生、自動インストール、審査対象外の上流音源は追加していません。
