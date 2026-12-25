# scheduling

友人との日程調整アプリ（調整さんの簡易版）。練習用の個人開発。

## やりたいこと

自分が候補日を用意し、URLを受け取った友人が名前と ○ / △ / × を入力する。それだけ。

## 構成

- 画面: `public/index.html`（1枚、`/?id=<イベントID>`）
- API: `src/index.js`（Cloudflare Workers）
- DB: Cloudflare D1
- インフラ: OpenTofu（`main.tf`）。state は Cloudflare R2 の非公開バケットに置く
- 反映: GitHub Actions（`.github/workflows/deploy.yml`）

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

- APIトークン、R2 のアクセスキー（手元では環境変数、GitHub では Environment `production` の Secret で渡す）
- `*.tfvars`、`*.tfstate*`、`.terraform/`
- 実際の予定、イベントID、友人の名前

## 進め方

issue を `/factory <issue の URL>`（`.claude/skills/factory/SKILL.md`）に渡し、実装・PR・レビュー・自動マージの予約までを Claude が進める。

- 原則、自動マージする。CI（`test`）が通り、レビューの must が 0 件であること
- DB の変更だけは自動マージせず、人が確認してマージする
- Worker と画面は、`main` へのマージ後に GitHub Actions が本番へ反映する
- DB の変更の反映（D1 を変える `tofu apply`、D1 での SQL の実行）は人が行う。`plan` に D1 の変更か、削除・作り直しがあると、自動の反映は止まる
- main への直接 push、force push、リポジトリの設定の変更はしない

### DB の変更

次のどれかに当たるもの。コードの変更とは別の PR にし、先にマージ・反映する。

- `schema.sql` の追加・変更
- `main.tf` の D1（`cloudflare_d1_database`）の追加・変更・削除
- コードの中でテーブルの定義を変える SQL、既存のデータを更新・削除する SQL

既存のテーブルへの `SELECT` と、回答を追加する `INSERT` だけなら、DB の変更とはみなさない。

## コミット

日本語で `<type>: <内容>`。type は `feat` / `fix` / `docs` / `test` / `refactor` / `chore`。
