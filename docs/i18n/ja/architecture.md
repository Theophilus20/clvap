---
title: アーキテクチャ
order: 3
---
# アーキテクチャ

CLVAP は2つの部分から成り、Avalanche ネイティブの相互運用レイヤーでつながっています。

```text
 AVALANCHE L1                                         AVALANCHE C-CHAIN
 ┌───────────────────────────────────────┐            ┌────────────────────────────────────────┐
 │ revenue ─▶ AccrualModule               │            │ NativeTokenHome                         │
 │   gas fees │ rateBps ─▶ CLVAP           │            │   └─receiveTokens{value}─▶ Receiver    │
 │   app rev  │ rest    ─▶ L1 treasury     │            │        └─▶ StrategyRouter ─┬─▶ Burn    │
 │   MEV      ▼                            │            │                            ├─▶ Stake   │
 │   convert: adapter │ Dutch auction     │            │                            ├─▶ Lock    │
 │   flush() ── ICTT sendAndCall ────────────────────────▶ (AVAX + payload)          └─▶ Treasury│
 │   config  ── Teleporter ──────────────────────────────▶ rate log ─▶ Registry               │
 └───────────────────────────────────────┘            └────────────────────────────────────────┘
```

## 貢献のライフサイクル

1. **取得。** 収益は、ネイティブ手数料（Subnet-EVM の `RewardManager` をモジュールに向ける）、プッシュまたは同期された ERC20、MEV の分配として届きます。モジュールは `rateBps` 分を保持し、残りを同じトランザクションで L1 のトレジャリーへ送ります。
2. **変換。** キーパーは許可リスト済みアダプターでスワップし、モジュール自身の残高差分によるスリッページ保護をかけます。あるいは価格が直線的に下がるダッチオークションのインテントを開き、どのソルバーでも部分的または全体的に約定できます。
3. **コミット。** 変換のたびにハッシュチェーンが延長されます：`digest = keccak(prev, chainid, tokenIn, amountIn, avaxOut, venue, block)`。
4. **転送。** しきい値または時間間隔に達すると、誰でも `flush()` を呼び出せます。これは ICTT `sendAndCall` を呼び出し、L1 上の AVAX リモートをバーンします。続いて C-Chain の `NativeTokenHome` が、ネイティブ AVAX をペイロードとともにレシーバーへ解放します。
5. **認証。** レシーバーは4点を確認します：信頼されたトークンホーム、登録済みでアクティブな `sourceBlockchainID`、`originSenderAddress` としての登録済みモジュール、`originTokenTransferrerAddress` としての登録済み AVAX リモートです。
6. **実行。** ルーターが配分ベクトルに従って分割します。バーンは coreth のブラックホール `0x0100…0000` へ、ステークはプロトコル保有の sAVAX を発行し、ロックは AVAX を1・2・4年保持し、トレジャリー分はガバナンスへ送られます。
7. **記録。** レジストリは、nonce の無効化子、累計 AVAX と USD、送り先別合計、日次のリングバッファ集計、ICM で認証されたレートログを保存します。

## 戦略は配分ベクトル

すべての戦略は、合計 10,000 のベーシスポイントで表す `(burn, stake, lock, treasury)` ベクトルで、レートと一緒に `uint64` にパックされます。`BURN`、`STAKE`、`TIMELOCK`、`TREASURY` は単一ベクトルで、`HYBRID` は任意の組み合わせです。ルーターは端数を最も大きい割合の送り先に割り当てるため、`burned + staked + locked + treasury == msg.value` が常に成り立ちます。ファズテストとインバリアントテストでこの性質を検証しています。

## データ層

レジストリは、L1 ごとに384スロットの日次リングバッファを持ち、エコシステム全体用にもひとつ持ちます。これにより O(1) の書き込みとどのコントラクトからも読めるビューが得られます：

| ビュー | 戻り値 |
|---|---|
| `stats(id)` | 累計 AVAX / USD、送り先別合計、貢献数 |
| `windowTotals(id, days)` | 1〜365日の移動合計 |
| `dailySeries(id, days)` | グラフ用の日次系列 |
| `leaderboard(days, limit)` | 順位表（`days = 0` で累計） |
| `configHistory(id)` | ICM で認証されたレートと戦略のログ |
| `standings(days, offset, count)` | 非常に大きなレジストリ向けの、ページ単位の未ソート順位 |
