# デスクトップ版の歌詞 API

[繁體中文](lyric-api.md) · [English](lyric-api.en.md) · **日本語** · [한국어](lyric-api.ko.md)

## 有効化と接続

Electron デスクトップ版の設定で歌詞 API を有効にします。コマンドパレットからも切り替えられ、設定は再起動後も保持されます。待ち受けは IPv4 ループバックの `127.0.0.1:32109` のみです。IPv6 に解決される場合がある `localhost` ではなく、このアドレスを使用してください。接続できない場合は、アプリの起動、機能の有効化、ポートの空きを確認してください。Folia One ウェブ版の API ではありません。

```bash
curl --fail --silent --show-error http://127.0.0.1:32109/v1/lyric
```

## HTTP 応答

| 状態 | 意味 |
| --- | --- |
| `GET /v1/lyric` → `200` | 成功：歌詞の JSON または JSON の `null`（歌詞なし） |
| `OPTIONS /v1/lyric` → `204` | プリフライト成功。本文なし |
| `404` | 不明なパス |
| `405` | 未対応メソッド。`Allow: GET, OPTIONS` を返却 |

## データ形式・時刻・互換性

読み取り専用のスナップショットです。再生位置、再生状態、現在行の番号、再生操作は含みません。JSON のキー順は保証されません。

```ts
type LyricResponse = LyricData | null;

interface LyricData {
  offset: number;
  clipStartMs: number;
  lines: LyricLine[];
  wordByWord: boolean;
  title?: string;
  artist?: string;
}

interface LyricLine {
  text: string;
  startTime: number;
  endTime: number;
  words: LyricWord[];
  translation?: string;
  romanization?: string;
  backgroundVocals?: BackgroundVocal[];
}

interface LyricWord {
  text: string;
  startTime: number;
  endTime: number;
}

interface BackgroundVocal {
  text: string;
  startTime: number;
  endTime: number;
  words: LyricWord[];
  translation?: string;
  romanization?: string;
}
```

`startTime` と `endTime` は秒、`offset` と `clipStartMs` はミリ秒です。正の `offset` は歌詞を遅らせます。歌詞時刻は「試聴の再生秒数 + (clipStartMs − offset) / 1000」で求めます。64.3 秒から始まる試聴を 9 秒再生した場合、オフセットがなければ 73.3 秒です。表示上の再生位置や曲長は変更しないでください。旧 v1 で `clipStartMs` がない場合は 0 として扱います。

`wordByWord: true` は配信元の単語単位の時刻を示します。`false` は元データにない推定時刻なので、正確な単語時刻として扱わないでください。行単位の歌詞では通常 `words` が補完されますが、空配列にも対応してください。翻訳、ローマ字、バックボーカルはデータがある場合のみ含まれます。内部 ID、表示ヒント、TTML 描画情報は公開仕様ではありません。

### 最小の応答例

```json
{
  "offset": 0,
  "clipStartMs": 0,
  "lines": [{"text": "Hello", "startTime": 1.2, "endTime": 2, "words": [{"text": "Hello", "startTime": 1.2, "endTime": 2}]}],
  "wordByWord": true
}
```

## アクセスの範囲

認証はなく、応答に `Access-Control-Allow-Origin: *` が含まれます。信頼できるローカルクライアントのみで使用し、ポート転送や公開リバースプロキシで外部に公開しないでください。ブラウザー側の制限が適用される場合があります。曲の切り替えを検出する場合は低頻度で取得してください。

[実装とテスト](../electron/lyricApi.cjs) · [HTTP contract tests](../test/unit/electron/lyricApi.test.ts)
