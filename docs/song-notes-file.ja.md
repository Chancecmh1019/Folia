# 楽曲メモのバックアップ形式

[繁體中文](song-notes-file.md) · [English](song-notes-file.en.md) · **日本語** · [한국어](song-notes-file.ko.md)

設定のストレージとバックアップ画面で、メモの「モーメント」にあるタグ、コメント、時刻を UTF-8 の `.folia-notes.json` として書き出せます。これは特定時点のバックアップと取り込みで、リアルタイム同期ではありません。

## ファイルの構造

[JSON の例](examples/example.folia-notes.json)では架空の音源を使っています。最上位の `format` は `folia-song-notes`、現在の `version` は整数 `1` です。`tags` はタグ、`songs` は曲とメモを保存します。コメントの `at` は秒単位の再生位置で、省略した場合は時刻のないコメントになります。`createdAt`、`editedAt`、`updatedAt`、`exportedAt` はミリ秒単位です。楽曲参照は [Folia プレイリスト](folia-playlist-file.ja.md)と同じ形式です。

取り込み時に楽曲とコメントの内部識別子を作り直します。上限は 256 MiB、200,000 曲です。1 曲あたりタグ 32 個、コメント 1,000 件で、タグは 64 文字、コメントは 10,000 文字までです。

## 取り込みと互換性

形式を検証して変更をプレビューし、ユーザーの確認後に保存します。不足するタグやコメントを追加するだけで、既存のメモや曲情報は上書きしません。同じ曲の同じ再生位置にある同文のコメントは重複追加しません。一致しないローカル曲や外部プレーヤーの曲は除外します。単一トランザクションで書き込むため、失敗時に変更の一部は残りません。

setobox の Music Notes モジュールが出力した `music-notes` v1 または v2 の JSON も取り込めます。同一オリジンに `FoliaMusicNotes` データベースがあれば読み取れます。モジュールのデータベースを作成、更新、変更することはありません。確認後、設定済み音源から不足情報を取得できる場合があります。失敗しても取り込んだ情報は残ります。共有前にコメント、タグ、識別可能な音楽情報を確認してください。

実装は [songNotesFile.ts](../src/components/song-notes/songNotesFile.ts) と [songNotesService.ts](../src/components/song-notes/songNotesService.ts) にあります。旧形式とモジュール変換の詳細は[過去の技術資料](https://github.com/Chancecmh1019/Folia/blob/360aeedd3720ed716789c8d6c0cdaa201e1e0f86/docs/song-notes-file.md)を参照してください。
