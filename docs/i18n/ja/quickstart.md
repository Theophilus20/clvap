---
title: クイックスタート
order: 2
---
# クイックスタート

約5分で、プロトコル全体をローカルで動かせます：コントラクト、テスト、複数 L1 の経済シミュレーション、そしてライブのオンチェーンデータを読むこのダッシュボードです。

## 必要なもの

- Node.js 22 以降
- Git

## 1. インストールとテスト

```bash
cd contracts
npm install
npm test
```

テストスイートは57件です：ユニット、エンドツーエンド、攻撃シナリオ、ファズ、インバリアントの各テストに加え、レシーバーの最悪ケースのコストを約 907k ガスに固定するガステストがあります。

## 2. ダッシュボードの起動

```bash
cd app
npm install
npm run dev        # http://localhost:5180
```

ダッシュボードは **シミュレーション** モードで開きます。CLVAP を運用する12本の架空 L1 による決定論的なモデルです。

## 3. ローカルチェーンでライブ運用

```bash
cd contracts
npx hardhat node                                              # terminal 1
npx hardhat run scripts/deploy-local.ts --network localhost   # terminal 2
```

このスクリプトは、ひとつのローカル EVM 上に C-Chain のコアと3つの L1 アクルーアルモジュールをデプロイし、45日分の貢献を実際の **ICTT → レシーバー → ルーター → レジストリ** の経路に流します。`app/public/deployment.local.json` が書き出され、ヘッダーの表示が **Chain 31337** に切り替わります。

> Teleporter と ICTT には実際のバリデーターセットが必要なため、ローカルでは ICM と ICTT のエンドポイントはモックです。[メインネットへのデプロイ](/docs/deployment) のフォークリハーサルでは、実際の Chainlink フィード、sAVAX、C-Chain の状態を使います。

## 4. 本番環境のサポートデスク

```bash
cd app
npm run build
SUPPORT_SECRET=<random-32-bytes> SUPPORT_EMAIL_TO=<team inbox> SUPPORT_EMAIL_FROM=<support@your-domain> RESEND_API_KEY=<key> npm start   # :8080
```

`server/serve.ts` は、サイトとボット対策済みの `/api/support` エンドポイントを提供します。チケットはチームの受信箱にメールで届き（独自ドメインから Resend で送信。Gmail などの SMTP サーバーも使用可）、Slack や Discord の Webhook にも送れます。チームのアドレスはサーバー設定にだけ置かれ、サイトには表示されません。Vercel では同じエンドポイントがサーバーレス関数として動きます（README を参照）。`TURNSTILE_SECRET` と `VITE_TURNSTILE_SITE_KEY` を設定すると、組み込みのプルーフ・オブ・ワークに加えて Cloudflare Turnstile を使えます。

## 5. メインネットデプロイのリハーサル

```bash
npx hardhat run scripts/deploy-cchain.ts --network avalancheFork
```

ライブの Avalanche メインネットをフォークし、本番デプロイを最初から最後まで実行します：実際のコントラクトに対する事前チェック、タイムロックへの引き継ぎ、そして実際の連携を通じて AVAX をバーン・ステーク・価格評価するスモークテストです。
