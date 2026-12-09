---
title: 統合ガイド
order: 5
---
# 統合ガイド

このガイドは L1 チーム向けです。CLVAP がガストークンの変更や主権の放棄を求めることはありません。送る収益の割合も送り先も、あなたが決めます。

## 前提条件

- **Teleporter** がデプロイされた EVM L1（Subnet-EVM）。Teleporter はすべてのチェーンで同じアドレスにあります。
- L1 上の **ICTT AVAX リモート**（`ERC20TokenRemote`）と、それと対になる C-Chain 上の AVAX **NativeTokenHome**。
- ガストークンのラップ版（WETH9 形式）。
- 管理者となるガバナンスコントラクト。Safe の背後に置いた `TimelockController` が理想です。

## 1. アクルーアルモジュールのデプロイ

[統合ビルダー](/integrate) でレートと戦略を選び、本番用スクリプトでデプロイします：

```bash
L1_RPC_URL=https://your-l1/rpc DEPLOYER_KEY=0x… \
L1_NAME=MyL1 L1_ADMIN=0xTimelock L1_TREASURY=0xTreasury KEEPER=0xKeeper \
AVAX_REMOTE=0x… WRAPPED_NATIVE=0x… C_CHAIN_TOKEN_HOME=0x… \
CLVAP_RECEIVER=0x… CLVAP_FALLBACK=0x… RATE_BPS=1000 SPLIT=10000,0,0,0 \
npx hardhat run scripts/deploy-l1.ts --network l1
```

事前チェックは Warp プリコンパイルから Avalanche のブロックチェーン ID を読み取り、すべての依存関係が存在することを確認します。その後、タイムロックへの2段階の管理者移転を開始します。

## 2. 収益を送る

Subnet-EVM の **RewardManager** プリコンパイルで、ブロック手数料の受取先をモジュールにします：

```solidity
IRewardManager(0x0200000000000000000000000000000000000004).setRewardAddress(accrualModule);
```

アプリの収益は `deposit()` でプッシュするか、直接送金して `sync()` で計上できます。

## 3. C-Chain での登録

CLVAP ガバナンスが、タイムロックを通じてあなたのブロックチェーン ID、モジュール、AVAX リモートを登録します。`deploy-l1.ts` は署名するだけのトランザクション一式を `deployments/l1-<name>.json` に書き出します。登録が済んだら `announceConfig()` を呼び出し、現在のレートをレジストリの認証済みログに載せてください。

## 4. 運用

- **キーパー** は蓄積したトークンを許可リスト済みアダプターで変換するか、流動性の低いトークン向けにダッチオークションを開きます。
- `flushThreshold` 以上の AVAX が蓄積するか `maxFlushInterval` が経過すると、**誰でも** `flush()` を呼び出せます。
- リレイヤーが **リレイヤー手数料** を必要とする場合は、`relayerFee`（ICTT の `primaryFee`）として各送信から支払われ、貢献としては計上されません。

## レートと戦略の選び方

| 目的 | 推奨戦略 |
|---|---|
| AVAX の希少性を最大化 | `BURN` 100% |
| ネットワークのセキュリティと利回り | `STAKE` 100%（プロトコル保有の sAVAX） |
| 選択肢を残した希少性 | `TIMELOCK`（2年または4年） |
| バランス型 | `HYBRID` 60 / 20 / 20 / 0 |

レートは 1% から 20% の範囲でなければなりません。変更は適用まで最低7日かかるため、コミュニティとエコシステムが事前に把握できます。
