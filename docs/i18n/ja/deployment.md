---
title: メインネットへのデプロイ
order: 6
---
# メインネットへのデプロイ

本番用スクリプトは、ミスがあればデプロイ **前** に失敗し、デプロイ **後** にはデプロイ担当者に一切の権限が残らないように作られています。

## 検証済みのメインネット依存関係

以下はすべてライブのチェーンから読み取ったもので、事前チェックがオンチェーンで再検証します：

| 依存関係 | Avalanche C-Chain | 実施するチェック |
|---|---|---|
| C-Chain のブロックチェーン ID | `0x0427d4b2…3fd652` | Warp プリコンパイル `getBlockchainID()` |
| TeleporterMessenger | `0x253b2784c75e510dD0fF1da844684a1aC0aa5fcf` | バイトコードの存在 |
| Chainlink AVAX / USD | `0x0A77230d17318075983913bC2145DB16C7366156` | `description() == "AVAX / USD"`、新しいラウンド |
| sAVAX（リキッドステーキング） | `0x2b2C81e08f1Af8835a78Bb2A90AE924ACE0eA4bE` | `symbol() == "sAVAX"` |
| AVAX NativeTokenHome | L1 ごとに指定 | バイトコードの存在 |

Fuji では、事前チェックはブロックチェーン ID `0x7fc93d85…ac10d5`、同じ Teleporter アドレス、AVAX / USD フィード `0x5498BB86BC934c8D34FDA08E81D444153d0D06aD` を確認します。

## 1. メインネットのフォークでリハーサル

```bash
npx hardhat run scripts/deploy-cchain.ts --network avalancheFork
```

リハーサルはフォークしたメインネット状態にすべてをデプロイし、10 AVAX のハイブリッド貢献を **実際の** Chainlink フィード、**実際の** sAVAX、**実際の** ブラックホールに通します。続いてマルチシグになりすましてタイムロックへの引き継ぎを完了し、どこかで想定と違えば明確に失敗します。成功時の出力は次のとおりです：

```text
✔ Chainlink feed description         "AVAX / USD"
✔ Liquid staking token               0x2b2C…a4bE symbol "sAVAX"
✔ 10 AVAX contribution → burned 4 · sAVAX shares 2.309 · USD $56.82 (live Chainlink)
✔ every contract is administered by the timelock; deployer holds no roles
Rehearsal passed.
```

## 2. デプロイ

```bash
AVALANCHE_RPC_URL=https://… DEPLOYER_KEY=0x… \
CLVAP_MULTISIG=0xYourSafe AVAX_TOKEN_HOMES=0xHome1,0xHome2 \
npx hardhat run scripts/deploy-cchain.ts --network avalanche
```

| 変数 | 既定値 | 意味 |
|---|---|---|
| `CLVAP_MULTISIG` | 必須 | タイムロックを通じて提案・実行する Safe |
| `AVAX_TOKEN_HOMES` | なし | 信頼する ICTT ホーム（カンマ区切り） |
| `TIMELOCK_MIN_DELAY` | メインネットでは `172800` | タイムロックの遅延（秒）。メインネットでは事前チェックが1日以上を要求 |
| `PRICE_FEED_MAX_AGE` | `90000` | オラクルの鮮度の上限 |
| `CLVAP_TREASURY` | タイムロック | トレジャリーおよびロックの受益者 |

## 3. 管理者の引き継ぎ

スクリプトはすべてのコントラクトで `beginDefaultAdminTransfer(timelock)` を開始し、Safe Transaction Builder 用のファイルを2つ書き出します：

- `deployments/avalanche-handoff-1-schedule.safe.json`：すべてのコントラクトの `acceptDefaultAdminTransfer()` を予約
- `deployments/avalanche-handoff-2-execute.safe.json`：遅延後に実行

両方を実行すると、すべてをタイムロックが管理し、マルチシグはガーディアンロール（一時停止）のみを持ち、デプロイ担当者は何も持たなくなります。

## ローンチ前チェックリスト

- [ ] 独立したセキュリティ監査を完了し、指摘事項を解決済み
- [ ] デプロイする正確なコミットでフォークリハーサルが成功
- [ ] マルチシグの署名者としきい値を確認済み。マルチシグはコントラクトである
- [ ] 各 L1 チームと AVAX NativeTokenHome のアドレスを確認済み
- [ ] Snowtrace でコントラクトを検証済み
- [ ] `ContributionReceived`、`PriceUnavailable`、`Paused`、失敗した ICTT 呼び出しの監視が稼働中
- [ ] インシデント対応手順に合意済み：誰が一時停止できるか、フォールバック資金をどう照合するか
