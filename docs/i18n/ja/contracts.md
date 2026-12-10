---
title: コントラクトリファレンス
order: 4
---
# コントラクトリファレンス

Solidity 0.8.28、OpenZeppelin 5、IR 経由でコンパイル。管理者を持つすべてのコントラクトは `AccessControlDefaultAdminRules` を使っており、管理者の移転は2日間の遅延を伴う2段階で行われます。

## L1 コントラクト

### AccrualModule

| 関数 | 権限 | 目的 |
|---|---|---|
| `deposit(token, amount)` | 誰でも | ERC20 収益をプッシュ（送金手数料付きトークンにも対応） |
| `depositNative()` | 誰でも | ネイティブ収益をプッシュ（ラップされる） |
| `harvestNative()` | 誰でも | `RewardManager` が入金した手数料を計上 |
| `sync(token)` | 誰でも | 直接送られたトークンを計上 |
| `proposeConfig(rate, split, tier)` | 管理者 | 変更を予約。`configDelay`（7日以上）後に有効 |
| `executeConfig()` | 誰でも | 満了した変更を適用し、Teleporter で通知 |
| `convert(token, amountIn, adapter, minOut, deadline, data)` | キーパー | 許可リスト済みアダプターでスワップ |
| `openAuction(token, amountIn, startOut, endOut, duration)` | キーパー | トークンをダッチオークションに預託 |
| `fill(id, amountIn, maxAvaxIn)` | 誰でも | ソルバーによる約定（部分約定可） |
| `closeAuction(id)` | キーパー / 期限後は誰でも | 未約定の預託を戻す |
| `flush()` | 誰でも | しきい値または時間間隔に達したら蓄積した AVAX を C-Chain へ送る |
| `pause()` / `unpause()` | ガーディアン / 管理者 | 変換と送信の緊急停止 |

### UniswapV2Adapter

あらゆる V2 型 AMM に対応するステートレスなアダプター。`data = abi.encode(address[] path, uint256 deadline)`。

## C-Chain コントラクト

### CLVAPReceiver

`INativeSendAndCallReceiver.receiveTokens`（ICTT）と `ITeleporterReceiver.receiveTeleporterMessage`（ICM）を実装します。認証に失敗するとリバートし、ICTT がその AVAX を flush の `fallbackRecipient` へ送ります。

### StrategyRouter

`execute(sourceChainId, packedSplit, lockTier)` は `CALLER_ROLE` を持つアドレス（レシーバー）だけが呼び出せ、送り先別の正確な金額を返します。

### エグゼキューター

| コントラクト | 動作 |
|---|---|
| `BurnExecutor` | 自己破壊するインシネレーターを通じて、AVAX を C-Chain のブラックホール `0x0100000000000000000000000000000000000000` へ移します。この経路が失敗した場合は、リバートせずに鍵のない `0x…dEaD` アドレスへバーンします |
| `StakeExecutor` | リキッドステーキング（メインネットでは sAVAX）へ `submit()`。引き出し経路はなく、ステークは恒久的にプロトコル保有です。ステーキングが停止中の場合、AVAX は `pendingStake` として保持され、後で誰でも `stakePending(sourceChainId)` を呼び出せます |
| `TimelockExecutor` | 貢献ごとに1・2・4年ロック。満期後は誰でも `release(id)` を呼び出せます |
| `TreasuryExecutor` | ガバナンス管理のトレジャリーへ送金 |

### ContributionRegistry

プロトコルへのすべての貢献を記録するオンチェーンの台帳です。`recordContribution` と `recordConfig` は `WRITER_ROLE`（レシーバー）に限定されています。履歴を失わずにレシーバーを交換できます。

## ワイヤーフォーマット

```solidity
struct Contribution {
    uint64 nonce; uint64 timestamp; uint64 split; uint8 lockTier;
    uint32 conversions; bytes32 conversionDigest;
}
// payload = abi.encode(uint8 version = 1, uint8 kind = 1, Contribution)
```
