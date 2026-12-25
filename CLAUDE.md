# scheduling

友人との日程調整アプリ（調整さんの簡易版）。練習用の個人開発。

## やりたいこと

自分が候補日を用意し、URLを受け取った友人が名前と ○ / △ / × を入力する。それだけ。

## 構成

- 画面: `public/index.html`（1枚、`/?id=<イベントID>`）
- API: `src/index.js`（Cloudflare Workers）
- DB: Cloudflare D1
- インフラ: OpenTofu（`main.tf`）

フレームワーク、ビルド、wrangler は使わない。`src/index.js` は1ファイルで完結させる。

## 管理の分担

| 対象 | 管理 |
|---|---|
| Worker、D1本体、workers.dev の公開設定 | OpenTofu |
| テーブル、予定、回答 | D1の中（管理画面のコンソールでSQLを実行） |

テーブル定義は `schema.sql` に残す。

## API

- `GET /api/events/:id`: 候補日と回答一覧の取得
- `POST /api/events/:id/answers`: 回答の追加

イベントの作成・一覧のAPIは作らない。存在しないIDには404を返す。

## データ

- `events`: `id`（ランダム）, `title`, `dates`（JSON配列）
- `answers`: `id`, `event_id`, `name`, `choices`（JSON配列、`dates` と同じ順）

回答が入った後は `dates` の順番を変えない。

## 守ること

- ログインなし。推測できないイベントIDを知っている人だけが使える
- SQLの値は `prepare().bind()` で渡す
- 画面への表示は `innerHTML` ではなく `textContent` を使う
- 入力の文字数と件数に上限を付ける
- HTMLに `noindex` と `no-referrer` を入れる

## 公開リポジトリの注意

次のものはコミットしない。

- APIトークン（環境変数 `CLOUDFLARE_API_TOKEN` で渡す）
- `*.tfvars`、`*.tfstate*`、`.terraform/`
- 実際の予定、イベントID、友人の名前

## 進め方

実装は自分で書く。Claude は調べ方の案内とレビューを担当する。
