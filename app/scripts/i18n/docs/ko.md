=== index.md ===
---
title: 소개
order: 1
---
# 소개

CLVAP(Cross-L1 Value Accrual Protocol)는 Avalanche L1 수익의 일부를 AVAX로 보내는 스마트 컨트랙트 모음입니다.

Avalanche의 각 L1은 자체 가스 토큰을 쓸 수 있으므로, AVAX를 한 번도 보유하지 않고도 L1을 사용할 수 있습니다. CLVAP는 L1이 수익의 일부를 AVAX로 넘길 수 있는 방법을 제공합니다. L1 거버넌스가 비율(1~20%)과 AVAX를 보낼 곳을 정합니다.

- **소각:** 공급에서 영구히 제거합니다.
- **스테이크:** 리퀴드 스테이킹으로 스테이크하며, 프라이머리 네트워크 보호에 도움이 됩니다.
- **잠금:** 타임락에 1년, 2년 또는 4년 동안 보관합니다.
- **트레저리:** 거버넌스가 관리하는 트레저리로 보냅니다.

참여는 선택입니다. CLVAP는 Avalanche의 네이티브 상호 운용 기능(ICM, Teleporter, ICTT)만 사용합니다.

## 작동 방식

CLVAP 통합은 세 부분으로 이뤄집니다.

- **Accrual Module(L1):** 각 수익에서 정한 비율을 보관하고 나머지는 L1 트레저리로 보냅니다.
- **CLVAP Receiver(C-Chain):** 각 전달을 확인하고 AVAX를 소각, 스테이크, 잠금, 트레저리로 나눕니다.
- **Contribution Registry(C-Chain):** 모든 기여를 기록합니다. 다른 컨트랙트와 앱도 읽을 수 있습니다.

결제는 네 단계를 거칩니다.

1. Accrual Module이 각 수익에서 `rateBps`만큼 보관합니다.
2. 보관한 토큰을 승인된 DEX 어댑터나 솔버가 체결하는 더치 경매를 통해 AVAX로 바꿉니다.
3. 누구나 `flush()`를 호출할 수 있으며, 이는 AVAX와 라우팅 지시를 한 번의 ICTT `sendAndCall`로 C-Chain에 보냅니다.
4. 리시버가 전달을 확인하고 AVAX를 한 번의 트랜잭션으로 나누며, 레지스트리가 이를 기록합니다.

## 보안 모델

- **금액:** 리시버는 실제로 받은 AVAX(신뢰할 수 있는 ICTT 토큰 홈의 `msg.value`)를 집계합니다. 메시지에 적힌 금액은 절대 믿지 않습니다.
- **발신자 확인:** 소스 체인, 발신 모듈, 토큰 전송자가 모두 등록되어 있어야 합니다. ICM은 L1 검증자의 BLS 서명으로 메시지의 출처를 증명합니다.
- **비율 변경:** 비율은 1~20% 범위여야 합니다. 변경은 온체인 타임락에서 7일을 기다리며, Teleporter로 C-Chain에 공지됩니다.
- **거부된 전달:** 리시버가 전달을 거부하면 AVAX는 CLVAP 트레저리로 가고 기여로 집계되지 않습니다.

## 다음 단계

| 당신은… | 여기서 시작하세요 |
|---|---|
| 프로토콜을 검토 중 | [아키텍처](/docs/architecture) · [보안](/docs/security) |
| L1 팀 | [연동 가이드](/docs/integration) · [연동 빌더](/integrate) |
| 개발자 | [빠른 시작](/docs/quickstart) · [컨트랙트 레퍼런스](/docs/contracts) |
| 배포 담당 | [메인넷 배포](/docs/deployment) · [거버넌스](/docs/governance) |

=== quickstart.md ===
---
title: 빠른 시작
order: 2
---
# 빠른 시작

약 5분이면 로컬에서 전체 프로토콜을 실행할 수 있습니다. 컨트랙트, 테스트, 여러 L1으로 이루어진 경제 시뮬레이션, 그리고 실시간 온체인 데이터를 읽는 이 대시보드까지입니다.

## 요구 사항

- Node.js 22 이상
- Git

## 1. 설치 및 테스트

```bash
cd contracts
npm install
npm test
```

테스트 스위트는 63개입니다. 유닛, 엔드투엔드, 공격 시나리오, 퍼즈, 불변식 테스트와 함께, 리시버의 최악의 비용을 약 907k 가스로 고정하는 가스 테스트가 있습니다.

## 2. 대시보드 실행

```bash
cd app
npm install
npm run dev        # http://localhost:5180
```

대시보드는 **시뮬레이션** 모드로 열립니다. CLVAP를 운영하는 가상의 L1 12개로 구성된 결정론적 모델입니다.

## 3. 로컬 체인에 연결

```bash
cd contracts
npx hardhat node                                              # terminal 1
npx hardhat run scripts/deploy-local.ts --network localhost   # terminal 2
```

이 스크립트는 하나의 로컬 EVM에 C-Chain 코어와 L1 적립 모듈 3개를 배포한 뒤, 45일치 기여를 실제 **ICTT → 리시버 → 라우터 → 레지스트리** 경로로 흘려보냅니다. `app/public/deployment.local.json`이 생성되고, 헤더 배지가 **Chain 31337**로 바뀝니다.

> Teleporter와 ICTT에는 실제 검증자 집합이 필요하므로, 로컬에서는 ICM과 ICTT 엔드포인트가 목(mock)입니다. [메인넷 배포](/docs/deployment)의 포크 리허설은 실제 Chainlink 피드, sAVAX, C-Chain 상태를 사용합니다.

## 4. 프로덕션 지원 데스크

```bash
cd app
npm run build
SUPPORT_SECRET=<random-32-bytes> SUPPORT_EMAIL_TO=<team inbox> SUPPORT_EMAIL_FROM=<support@your-domain> RESEND_API_KEY=<key> npm start   # :8080
```

`server/serve.ts`는 사이트와 봇 방어가 적용된 `/api/support` 엔드포인트를 제공합니다. 티켓은 팀 받은편지함으로 이메일 발송되며(자체 도메인에서 Resend로 발송하며, Gmail 같은 SMTP 서버도 사용 가능), Slack이나 Discord 웹훅으로도 보낼 수 있습니다. 팀 주소는 서버 설정에만 있고 사이트에는 절대 표시되지 않습니다. Vercel에서는 같은 엔드포인트가 서버리스 함수로 실행됩니다(README 참고). `TURNSTILE_SECRET`과 `VITE_TURNSTILE_SITE_KEY`를 설정하면 기본 작업 증명에 Cloudflare Turnstile을 더할 수 있습니다.

## 5. 메인넷 배포 리허설

```bash
npx hardhat run scripts/deploy-cchain.ts --network avalancheFork
```

실시간 Avalanche 메인넷을 포크해 프로덕션 배포를 처음부터 끝까지 실행합니다. 실제 컨트랙트에 대한 사전 점검, 타임락 이관, 그리고 실제 연동을 통해 AVAX를 소각·스테이크·가격 산정하는 스모크 테스트까지 포함합니다.

=== architecture.md ===
---
title: 아키텍처
order: 3
---
# 아키텍처

CLVAP는 두 부분으로 이루어지며, Avalanche의 네이티브 상호 운용 계층으로 연결됩니다.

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

## 기여 생애 주기

1. **수집.** 수익은 네이티브 수수료(Subnet-EVM `RewardManager`를 모듈로 지정), 푸시 또는 동기화된 ERC20, MEV 분배로 들어옵니다. 모듈은 `rateBps`만큼 보관하고 나머지를 같은 트랜잭션에서 L1 트레저리로 보냅니다.
2. **변환.** 키퍼는 허용 목록 어댑터로 스왑하며, 모듈 자체의 잔액 변화로 슬리피지를 보호합니다. 또는 가격이 선형으로 내려가는 더치 경매 인텐트를 열어, 어떤 솔버든 일부 또는 전부를 체결할 수 있습니다.
3. **커밋.** 변환할 때마다 해시 체인이 연장됩니다: `digest = keccak(prev, chainid, tokenIn, amountIn, avaxOut, venue, block)`.
4. **전송.** 임계값이나 시간 간격에 도달하면 누구나 `flush()`를 호출할 수 있습니다. 이는 ICTT `sendAndCall`을 호출해 L1의 AVAX 리모트를 소각하고, 이어서 C-Chain의 `NativeTokenHome`이 네이티브 AVAX를 페이로드와 함께 리시버에 내보냅니다.
5. **인증.** 리시버는 네 가지를 확인합니다. 신뢰할 수 있는 토큰 홈, 등록되고 활성 상태인 `sourceBlockchainID`, `originSenderAddress`로서의 등록된 모듈, `originTokenTransferrerAddress`로서의 등록된 AVAX 리모트입니다.
6. **실행.** 라우터가 배분 벡터에 따라 분할합니다. 소각은 coreth 블랙홀 `0x0100…0000`으로, 스테이크는 프로토콜 소유 sAVAX를 발행하며, 잠금은 AVAX를 1·2·4년 보관하고, 트레저리 몫은 거버넌스로 전달됩니다.
7. **기록.** 레지스트리는 nonce 무효화 값, 누적 AVAX와 USD, 목적지별 합계, 일일 링 버퍼 집계, ICM으로 인증된 비율 로그를 저장합니다.

## 전략은 배분 벡터입니다

모든 전략은 합계가 10,000인 베이시스 포인트 단위의 `(burn, stake, lock, treasury)` 벡터이며, 비율과 함께 `uint64` 하나에 패킹됩니다. `BURN`, `STAKE`, `TIMELOCK`, `TREASURY`는 단일 벡터이고 `HYBRID`는 임의의 조합입니다. 라우터는 반올림 잔돈을 비중이 가장 큰 목적지에 배정하므로 `burned + staked + locked + treasury == msg.value`가 항상 성립합니다. 퍼즈 테스트와 불변식 테스트로 이 성질을 검증합니다.

## 데이터 계층

레지스트리는 L1마다 384칸짜리 일일 링 버퍼를 두고, 생태계 전체용으로도 하나를 둡니다. 덕분에 O(1) 쓰기와 어떤 컨트랙트든 읽을 수 있는 뷰를 제공합니다.

| 뷰 | 반환값 |
|---|---|
| `stats(id)` | 누적 AVAX / USD, 목적지별 합계, 기여 횟수 |
| `windowTotals(id, days)` | 1~365일 이동 합계 |
| `dailySeries(id, days)` | 차트용 일일 시계열 |
| `leaderboard(days, limit)` | 순위표 (`days = 0`이면 누적) |
| `configHistory(id)` | ICM으로 인증된 비율 및 전략 로그 |
| `standings(days, offset, count)` | 매우 큰 레지스트리를 위한 페이지 단위의 정렬되지 않은 순위 |

=== contracts.md ===
---
title: 컨트랙트 레퍼런스
order: 4
---
# 컨트랙트 레퍼런스

Solidity 0.8.28, OpenZeppelin 5, IR 경유 컴파일. 관리자가 있는 모든 컨트랙트는 `AccessControlDefaultAdminRules`를 사용하므로, 관리자 이전은 2일 지연이 있는 2단계로 이루어집니다.

## L1 컨트랙트

### AccrualModule

| 함수 | 권한 | 용도 |
|---|---|---|
| `deposit(token, amount)` | 누구나 | ERC20 수익 푸시 (전송 수수료 토큰도 안전) |
| `depositNative()` | 누구나 | 네이티브 수익 푸시 (래핑됨) |
| `harvestNative()` | 누구나 | `RewardManager`가 입금한 수수료 반영 |
| `sync(token)` | 누구나 | 직접 전송된 토큰 반영 |
| `proposeConfig(rate, split, tier)` | 관리자 | 변경 예약, `configDelay`(7일 이상) 후 적용 |
| `executeConfig()` | 누구나 | 만기된 변경을 적용하고 Teleporter로 공지 |
| `convert(token, amountIn, adapter, minOut, deadline, data)` | 키퍼 | 허용 목록 어댑터로 스왑 |
| `openAuction(token, amountIn, startOut, endOut, duration)` | 키퍼 | 토큰을 더치 경매에 예치 |
| `fill(id, amountIn, maxAvaxIn)` | 누구나 | 솔버 체결, 부분 체결 가능 |
| `closeAuction(id)` | 키퍼 / 만료 후 누구나 | 체결되지 않은 예치금 반환 |
| `flush()` | 누구나 | 임계값이나 간격에 도달하면 적립된 AVAX를 C-Chain으로 전송 |
| `pause()` / `unpause()` | 가디언 / 관리자 | 변환과 전송의 긴급 정지 |

### UniswapV2Adapter

모든 V2 방식 AMM용 무상태 어댑터입니다. `data = abi.encode(address[] path, uint256 deadline)`.

## C-Chain 컨트랙트

### CLVAPReceiver

`INativeSendAndCallReceiver.receiveTokens`(ICTT)와 `ITeleporterReceiver.receiveTeleporterMessage`(ICM)를 구현합니다. 인증에 실패하면 되돌리고, ICTT가 그 AVAX를 flush의 `fallbackRecipient`로 보냅니다.

### StrategyRouter

`execute(sourceChainId, packedSplit, lockTier)`는 `CALLER_ROLE`을 가진 주소, 즉 리시버만 호출할 수 있으며, 목적지별 정확한 금액을 반환합니다.

### 실행기

| 컨트랙트 | 동작 |
|---|---|
| `BurnExecutor` | 자기 파괴하는 소각 컨트랙트를 통해 AVAX를 C-Chain 블랙홀 `0x0100000000000000000000000000000000000000`으로 옮깁니다. 이 경로가 실패하면 되돌리지 않고, 키가 없는 `0x…dEaD` 주소로 소각합니다 |
| `StakeExecutor` | 리퀴드 스테이킹(메인넷은 sAVAX)에 `submit()`. 출금 경로가 없어 스테이크는 영구히 프로토콜 소유입니다. 스테이킹이 일시 중지되면 AVAX는 `pendingStake`로 보관되고, 나중에 누구나 `stakePending(sourceChainId)`을 호출할 수 있습니다 |
| `TimelockExecutor` | 기여마다 1·2·4년 잠금. 만기 후 누구나 `release(id)`를 호출할 수 있습니다 |
| `TreasuryExecutor` | 거버넌스가 관리하는 트레저리로 전달 |

### ContributionRegistry

프로토콜의 모든 기여를 기록하는 온체인 원장입니다. `recordContribution`과 `recordConfig`는 `WRITER_ROLE`, 즉 리시버만 호출할 수 있습니다. 기록을 잃지 않고 리시버를 교체할 수 있습니다.

## 와이어 포맷

```solidity
struct Contribution {
    uint64 nonce; uint64 timestamp; uint64 split; uint8 lockTier;
    uint32 conversions; bytes32 conversionDigest;
}
// payload = abi.encode(uint8 version = 1, uint8 kind = 1, Contribution)
```

=== integration.md ===
---
title: 연동 가이드
order: 5
---
# 연동 가이드

이 가이드는 L1 팀을 위한 것입니다. 가스 토큰과 거버넌스는 그대로 유지됩니다. 어떤 비율의 수익을 어디로 보낼지는 직접 정합니다.

## 사전 요구 사항

- **Teleporter**가 배포된 EVM L1(Subnet-EVM). Teleporter는 모든 체인에서 같은 주소에 있습니다.
- L1의 **ICTT AVAX 리모트**(`ERC20TokenRemote`)와, 이와 짝을 이루는 C-Chain의 AVAX **NativeTokenHome**.
- 가스 토큰의 래핑 버전(WETH9 방식).
- 관리자 역할을 할 거버넌스 컨트랙트. Safe 뒤에 둔 `TimelockController`가 이상적입니다.

## 1. 적립 모듈 배포

[연동 빌더](/integrate)에서 비율과 전략을 고른 뒤, 프로덕션 스크립트로 배포합니다.

```bash
L1_RPC_URL=https://your-l1/rpc DEPLOYER_KEY=0x… \
L1_NAME=MyL1 L1_ADMIN=0xTimelock L1_TREASURY=0xTreasury KEEPER=0xKeeper \
AVAX_REMOTE=0x… WRAPPED_NATIVE=0x… C_CHAIN_TOKEN_HOME=0x… \
CLVAP_RECEIVER=0x… CLVAP_FALLBACK=0x… RATE_BPS=1000 SPLIT=10000,0,0,0 \
npx hardhat run scripts/deploy-l1.ts --network l1
```

사전 점검은 Warp 프리컴파일에서 Avalanche 블록체인 ID를 읽고, 모든 의존성이 존재하는지 확인합니다. 그런 다음 타임락으로의 2단계 관리자 이전을 시작합니다.

## 2. 수익 보내기

Subnet-EVM **RewardManager** 프리컴파일로 블록 수수료를 모듈로 지정합니다.

```solidity
IRewardManager(0x0200000000000000000000000000000000000004).setRewardAddress(accrualModule);
```

앱 수익은 `deposit()`으로 푸시하거나, 직접 전송한 뒤 `sync()`로 반영할 수 있습니다.

## 3. C-Chain에 등록

CLVAP 거버넌스가 타임락을 통해 블록체인 ID, 모듈, AVAX 리모트를 등록합니다. `deploy-l1.ts`는 서명만 하면 되는 번들을 `deployments/l1-<name>.json`에 기록합니다. 등록이 끝나면 `announceConfig()`를 호출해 현재 비율이 레지스트리의 인증된 로그에 나타나게 하세요.

## 4. 운영

- **키퍼**는 적립된 토큰을 허용 목록 어댑터로 변환하거나, 유동성이 낮은 토큰을 위해 더치 경매를 엽니다.
- `flushThreshold` 이상의 AVAX가 적립되거나 `maxFlushInterval`이 지나면 **누구나** `flush()`를 호출할 수 있습니다.
- 릴레이어에게 **릴레이어 수수료**가 필요하다면 `relayerFee`(ICTT `primaryFee`)로 각 전송에서 지급되며, 기여로 반영되지는 않습니다.

## 비율과 전략 선택

| 목표 | 권장 전략 |
|---|---|
| AVAX 공급을 영구적으로 줄이기 | `BURN` 100% |
| 네트워크 보안과 수익 | `STAKE` 100% (프로토콜 소유 sAVAX) |
| AVAX를 정해진 기간 동안 유통에서 제외 | `TIMELOCK` 2년 또는 4년 |
| 균형형 | `HYBRID` 60 / 20 / 20 / 0 |

비율은 1%에서 20% 사이여야 합니다. 변경은 적용까지 최소 7일이 걸리므로, 커뮤니티와 생태계가 미리 알 수 있습니다.

=== deployment.md ===
---
title: 메인넷 배포
order: 6
---
# 메인넷 배포

프로덕션 스크립트는 실수가 있으면 배포 **전에** 실패하고, 배포 **후에는** 배포자에게 어떤 권한도 남지 않도록 만들어졌습니다.

## 검증된 메인넷 의존성

아래 항목은 모두 실시간 체인에서 읽어 왔으며, 사전 점검이 온체인에서 다시 검증합니다.

| 의존성 | Avalanche C-Chain | 수행하는 검사 |
|---|---|---|
| C-Chain 블록체인 ID | `0x0427d4b2…3fd652` | Warp 프리컴파일 `getBlockchainID()` |
| TeleporterMessenger | `0x253b2784c75e510dD0fF1da844684a1aC0aa5fcf` | 바이트코드 존재 |
| Chainlink AVAX / USD | `0x0A77230d17318075983913bC2145DB16C7366156` | `description() == "AVAX / USD"`, 최신 라운드 |
| sAVAX (리퀴드 스테이킹) | `0x2b2C81e08f1Af8835a78Bb2A90AE924ACE0eA4bE` | `symbol() == "sAVAX"` |
| AVAX NativeTokenHome | L1별로 제공 | 바이트코드 존재 |

Fuji에서는 블록체인 ID `0x7fc93d85…ac10d5`, 동일한 Teleporter 주소, AVAX / USD 피드 `0x5498BB86BC934c8D34FDA08E81D444153d0D06aD`를 확인합니다.

## 1. 메인넷 포크에서 리허설

```bash
npx hardhat run scripts/deploy-cchain.ts --network avalancheFork
```

리허설은 포크한 메인넷 상태에 모든 것을 배포하고, 10 AVAX 하이브리드 기여를 **실제** Chainlink 피드, **실제** sAVAX, **실제** 블랙홀로 흘려보냅니다. 이어서 멀티시그를 가장해 타임락 이관을 완료하며, 어느 단계든 예상과 다르면 명확하게 실패합니다. 성공한 실행 결과는 다음과 같습니다.

```text
✔ Chainlink feed description         "AVAX / USD"
✔ Liquid staking token               0x2b2C…a4bE symbol "sAVAX"
✔ 10 AVAX contribution → burned 4 · sAVAX shares 2.309 · USD $56.82 (live Chainlink)
✔ every contract is administered by the timelock; deployer holds no roles
Rehearsal passed.
```

## 2. 배포

```bash
AVALANCHE_RPC_URL=https://… DEPLOYER_KEY=0x… \
CLVAP_MULTISIG=0xYourSafe AVAX_TOKEN_HOMES=0xHome1,0xHome2 \
npx hardhat run scripts/deploy-cchain.ts --network avalanche
```

| 변수 | 기본값 | 의미 |
|---|---|---|
| `CLVAP_MULTISIG` | 필수 | 타임락을 통해 제안·실행하는 Safe |
| `AVAX_TOKEN_HOMES` | 없음 | 신뢰할 ICTT 홈 (쉼표로 구분) |
| `TIMELOCK_MIN_DELAY` | 메인넷은 `172800` | 타임락 지연(초). 메인넷에서는 사전 점검이 최소 1일을 요구 |
| `PRICE_FEED_MAX_AGE` | `90000` | 오라클 최신성 한도 |
| `CLVAP_TREASURY` | 타임락 | 트레저리 및 잠금 수혜자 |

## 3. 관리자 이관

스크립트는 모든 컨트랙트에서 `beginDefaultAdminTransfer(timelock)`을 시작하고, Safe Transaction Builder 파일 두 개를 작성합니다.

- `deployments/avalanche-handoff-1-schedule.safe.json`: 모든 컨트랙트의 `acceptDefaultAdminTransfer()` 예약
- `deployments/avalanche-handoff-2-execute.safe.json`: 지연 후 실행

둘 다 실행되면 타임락이 모든 것을 관리하고, 멀티시그는 가디언 역할(일시 중지)만 가지며, 배포자는 아무것도 갖지 않습니다.

## 출시 체크리스트

- [ ] 독립 보안 감사를 완료하고 지적 사항을 해결함
- [ ] 배포할 정확한 커밋에서 포크 리허설이 통과함
- [ ] 멀티시그 서명자와 임계값을 확인함. 멀티시그는 컨트랙트임
- [ ] 각 L1 팀과 AVAX NativeTokenHome 주소를 확인함
- [ ] Snowtrace에서 컨트랙트를 검증함
- [ ] `ContributionReceived`, `PriceUnavailable`, `Paused`, 실패한 ICTT 호출에 대한 모니터링이 가동 중임
- [ ] 사고 대응 절차에 합의함: 누가 일시 중지할 수 있는지, 대체 자금을 어떻게 정산하는지

=== security.md ===
---
title: 보안
order: 7
---
# 보안

> CLVAP는 구현 수준에 도달했고 광범위하게 테스트되었지만, **아직 독립 감사를 받지 않았습니다**. 감사가 끝나기 전에는 큰 가치를 보내지 마세요.

## 내부 감사

2026년 12월의 내부 검토는 정적 분석, 한 줄씩 진행한 수동 검토, 장시간 퍼즈·불변식 테스트, 부하 테스트, 메인넷 포크 리허설을 결합했습니다. 모든 지적 사항을 수정했고 회귀 테스트로 보호합니다. 전체 보고서는 저장소의 `docs/audits/2026-12-internal-review.md`에 있습니다.

| ID | 지적 사항 | 심각도 | 상태 |
|---|---|---|---|
| CLV-01 | C-Chain 블랙홀이 일반 전송을 거부해 메인넷에서 소각이 실패함 | 높음 | 수정됨 |
| CLV-02 | 소각이 SELFDESTRUCT에 의존해 향후 EVM 변경으로 깨질 수 있음 | 중간 | 수정됨 (`0x…dEaD` 대체) |
| CLV-03 | 스테이킹 프로토콜이 중지되면 기여 전체가 트레저리로 반송됨 | 낮음 | 수정됨 (`pendingStake`) |
| CLV-04 | 릴레이어 수수료가 가치 대부분을 차지해도 간격 기반 전송을 강제할 수 있었음 | 낮음 | 수정됨 (수수료 ≤ 10%) |
| CLV-05 | 위조한 `X-Forwarded-For`로 지원 API의 요청 제한을 우회할 수 있었음 | 중간 | 수정됨 (`TRUST_PROXY`) |
| CLV-06 | 거버넌스 설정 함수에 제로 주소 검사가 없었음 | 낮음 | 수정됨 |
| CLV-07 | 웹훅 멘션 주입과 보안 헤더 누락 | 낮음 | 수정됨 |
| CLV-08 | 동시 요청 시 지원 API 요청 제한이 적용되지 않았고, 시간 데이터가 없으면 봇 검사를 건너뛰었음 | 중간 | 수정됨 |
| CLV-09 | L1이 약 100개가 되면 레지스트리 리더보드가 공개 RPC 가스 한도를 초과했음 | 중간 | 수정됨 |
| CLV-10 | 보류된 스테이크가 L1별 지분 귀속을 잃었음 | 낮음 | 수정됨 |
| CLV-11 | 잘못된 배포 입력으로 배포가 일부만 완료될 수 있었음 | 낮음 | 수정됨 |
| CLV-12 | 프로덕션 콘텐츠 보안 정책이 테마 스크립트와 인라인 글꼴을 차단했음 | 낮음 | 수정됨 |
| CLV-13 | 지연 로딩 페이지가 다운로드 실패 시 복구되지 않았음 | 낮음 | 수정됨 |
| CLV-14 | 프로덕션 서버 강화: 압축, 캐시, 오류 응답 | 정보 | 수정됨 |
| CLV-15 | 접근성: 텍스트 대비, 모든 문자 체계의 제목 앵커, 320 px 레이아웃 | 정보 | 수정됨 |
| CLV-16 | 서버리스 호스팅에서 재전송 방지와 요청 제한이 단일 인스턴스 안에서만 유지되었음 | 중간 | 수정됨 |
| CLV-17 | 브리지의 기본 가스 한도 때문에 실제 ICTT 브리지에서 모든 flush가 실패했음 | 중간 | 수정됨 |

## 위협 모델

| 위협 | 완화 방안 | 상태 |
|---|---|---|
| 허위 기여 신고 | 금액은 신뢰할 수 있는 ICTT 홈이 전달한 `msg.value`이며, ICM이 등록된 모듈과 리모트에서 왔음을 증명 | 제거됨 |
| 메시지 재전송 | Teleporter는 각 메시지를 한 번만 전달하고, 레지스트리도 `(blockchainId, nonce)`를 영구히 무효화 | 완화됨 |
| 변환 MEV / 샌드위치 | 키퍼 전용 어댑터와 잔액 변화 기반 `minOut`, 솔버 경쟁이 있는 더치 경매 | 완화됨 |
| 악의적인 비율 변경 | 변경 불가능한 1~20% 한도, 7일 이상의 타임락, Teleporter 공지 | 완화됨 |
| 오라클 장애 | USD는 회계에만 사용. 오래된 피드는 $0으로 기록되며 가치를 막지 않음 | 격리됨 |
| 순서가 뒤바뀐 릴레이 | 설정은 nonce가 엄격히 더 클 때만 적용, 기여는 순서와 무관 | 완화됨 |
| 소각 주소가 전송을 거부 | 자기 파괴하는 소각 컨트랙트로 블랙홀 코드를 실행하지 않고 입금. 실시간 메인넷 상태에서 검증됨 | 완화됨 |
| 관리자 키 탈취 | 2일 지연의 2단계 관리자 이전, 타임락 거버넌스, 일시 중지만 가능한 가디언 | 완화됨 |
| 리시버 버그 | 기록 손실 없이 리시버 교체 가능. 리시버가 중지되면 ICTT가 트레저리로 대체 전송 | 격리됨 |

## 테스트 중인 불변식

불변식 스위트는 입금, 변환, 전송, 릴레이, 시간 경과를 무작위로 실행하고, 매 단계 후 다음을 확인합니다.

1. 레지스트리에 반영된 모든 AVAX가 정확히 하나의 목적지에 도달했다.
2. 소각된 AVAX가 블랙홀 잔액 증가분과 같다.
3. L1에서 브리지된 AVAX가 C-Chain에 반영된 AVAX와 같다.
4. 모듈의 AVAX 장부가 실제 토큰 잔액과 같다.
5. 목적지별 내역의 합이 항상 누적 합계와 같다.

## 메인넷 포크 리허설에서 발견한 문제

C-Chain 블랙홀 `0x0100…0000`에는 **일반 AVAX 전송을 되돌리는** 레거시 바이트코드가 있습니다. 빈 로컬 체인에서는 소각이 정상처럼 보이지만, 메인넷에서는 모든 소각이 실패하고 트레저리로 대체 전송되었을 것입니다. `BurnExecutor`는 이제 블랙홀로 `selfdestruct`하는 일회용 `Incinerator`를 통해 소각하며, 코드를 실행하지 않고 입금합니다. 회귀 테스트는 블랙홀에 되돌리는 코드를 심은 상태에서도 소각이 도달함을 증명합니다.

## 정적 분석

내부 감사 기간에 Slither로 컨트랙트 52개를 모두 분석했습니다. 49개 결과를 모두 분류했으며, 실제 문제는 수정했고 나머지는 문서화된 오탐입니다(링 버퍼 인덱스를 약한 난수로 판단한 경우, 의도적인 잔액 변화 측정). Slither는 모든 풀 리퀘스트마다 CI에서도 실행됩니다.

## 취약점 신고

메인테이너에게 비공개로 알려 주세요. 보안 신고를 위해 공개 이슈를 만들지 마세요. 재현 단계와 해당 커밋을 함께 보내 주세요.

=== governance.md ===
---
title: 거버넌스
order: 8
---
# 거버넌스

## 역할

| 역할 | 보유자 | 권한 |
|---|---|---|
| `DEFAULT_ADMIN_ROLE` | CLVAPTimelock | 역할 부여, 실행기 설정, 가격 피드 설정 |
| `GOVERNOR_ROLE` (레지스트리) | CLVAPTimelock | L1 등록, 업데이트, 일시 중지 |
| `GUARDIAN_ROLE` (리시버) | CLVAP 멀티시그 | 일시 중지만 가능. 재개에는 타임락 필요 |
| `WRITER_ROLE` (레지스트리) | CLVAPReceiver | 기여와 설정 기록 |
| `CALLER_ROLE` (라우터) | CLVAPReceiver | 배분 분할 실행 |

각 L1에서는 적립 모듈의 관리자 역할을 해당 L1의 거버넌스가 보유합니다. CLVAP는 L1의 모듈에 대해 어떤 권한도 **없습니다**.

## 절차

1. 멀티시그가 `schedule` / `scheduleBatch`로 타임락에 작업을 제안합니다.
2. `minDelay`(메인넷은 2일)가 지나면 작업을 실행할 수 있습니다.
3. 멀티시그가 실행합니다. 누구나 타임락의 `CallScheduled` 이벤트를 지켜보고 지연 기간 동안 대응할 수 있습니다.

## 점진적 탈중앙화

레지스트리 데이터, 즉 기여 점수는 향후 거버넌스 가중치나 인센티브 프로그램에 활용될 수 있습니다. 기여 가중 거버넌스는 로드맵에 포함되어 있습니다(사양 §9, 4단계).

=== faq.md ===
---
title: 자주 묻는 질문
order: 9
---
# 자주 묻는 질문

### 우리 L1이 가스로 AVAX를 써야 하나요?
아니요. CLVAP는 자체 가스 토큰을 가진 L1을 위해 설계되었습니다. 수익의 일부만 보내며, 사용자는 AVAX를 전혀 다루지 않습니다.

### CLVAP가 설정한 비율보다 더 가져갈 수 있나요?
아니요. 모듈은 정확히 `rateBps`만 보관하고 나머지는 같은 트랜잭션에서 트레저리로 보냅니다. 비율은 변경할 수 없는 생성자 매개변수로 1~20%로 제한됩니다.

### C-Chain 리시버가 다운되거나 일시 중지되면요?
ICTT가 AVAX를 flush의 대체 수령인인 CLVAP 트레저리로 전달하며, 아무것도 반영되지 않습니다. 자금이 브리지에 묶이는 일은 없습니다.

### 릴레이어 비용은 누가 내나요?
선택적으로 모듈이 `relayerFee`를 통해 각 전송에서 지불합니다. 수수료는 기여로 계산되지 않습니다.

### USD 가치는 어떻게 계산하나요?
수령 시점의 C-Chain Chainlink AVAX / USD 가격을 사용합니다. 피드가 오래되었다면 레지스트리는 해당 기여를 $0으로 기록하고, AVAX는 그대로 흐릅니다.

### 대시보드 데이터는 실제인가요?
**시뮬레이션** 모드에서는 가상의 L1으로 만든 결정론적 모델을 보여 줍니다. 체인에 연결하면 배포된 `ContributionRegistry`를 직접 읽습니다.

=== changelog.md ===
---
title: 변경 기록
order: 10
---
# 변경 기록

## v1.2.0: 내부 감사

- **수정:** 소각 컨트랙트 경로가 실패하면 소각은 키가 없는 `0x…dEaD` 주소로 대체됩니다. 리퀴드 스테이킹이 중지된 동안 스테이크 몫은 `pendingStake`로 보관됩니다. 간격 기반 전송에는 릴레이어 수수료가 10% 이하여야 합니다. 제로 주소 검사와 인덱스된 이벤트 매개변수를 추가했습니다.
- **지원 API:** `X-Forwarded-For`는 프록시 뒤(`TRUST_PROXY=1`)에서만 신뢰하고, 웹훅 멘션을 무력화하며, 요청 제한 메모리에 상한을 두고, 콘텐츠 보안 정책을 설정했습니다.
- **확장성과 접근성:** 레지스트리 기간 합계는 주 단위 버킷을 읽습니다(1년에 365회 대신 약 64회). 리더보드는 O(n log n)으로 정렬하고, `standings`로 매우 큰 레지스트리를 페이지 단위로 조회합니다. 보류된 스테이크는 L1별로 기록되며 `stakePending`은 이제 출처 체인 ID를 받습니다. 앱은 페이지와 문서 언어를 필요할 때 불러오고 WCAG AA 대비를 충족합니다.
- **문서:** 모든 문서를 9개 언어로 제공하고, GitHub 커뮤니티 파일을 갖추었으며, CI에서 테스트·다국어 검사·Slither를 실행합니다.

## v1.1.0

- **메인넷 발견:** 포크 리허설로 실제 C-Chain 블랙홀이 일반 전송을 거부한다는 사실을 확인했습니다. 소각은 이제 자기 파괴하는 `Incinerator`를 거치며 회귀 테스트로 보호됩니다.
- **앱:** 9개 언어(English, 简体中文, 日本語, 한국어, Français, Español, Deutsch, Português, Русский)와 빌드 시 완전성 검사. 봇 방어 지원 데스크, 모바일 내비게이션, 휴대폰과 데스크톱에 설치할 수 있는 앱(PWA).
- **컨트랙트:** 모든 컨트랙트에 지연이 있는 2단계 관리자 이전(`AccessControlDefaultAdminRules`), `flush()`의 릴레이어 수수료 지원, 실행기 설정 함수의 제로 주소 검사, `CLVAPTimelock` 거버넌스 컨트랙트.
- **테스트:** 불변식 스위트(목적지, 블랙홀, 브리지, 모듈 장부 보존), 리시버 최악 가스 테스트, 릴레이어 수수료와 관리자 이전 테스트.
- **배포:** 온체인 사전 점검을 갖춘 프로덕션 C-Chain 및 L1 스크립트, Safe Transaction Builder 이관 번들, 실시간 스모크 테스트를 포함한 메인넷 포크 리허설.
- **앱:** 라이트·다크 테마의 새 디자인 시스템, Compound 아이덴티티, 픽셀·도트 매트릭스 모션 시스템, Unicode 로더, 문서·상태·법적 고지 페이지.

## v1.0.0

- 사양 v1.1의 첫 구현: 적립 모듈, ICTT 전송, 리시버, 라우터, 실행기 4개, 기여 레지스트리.

=== legal/terms.md ===
---
title: 이용약관
---
# 이용약관

_최종 업데이트: 2026년 12월 8일_

본 약관은 CLVAP 웹사이트와 대시보드(이하 "인터페이스")의 이용에 적용됩니다. 인터페이스를 이용하면 본 약관에 동의하는 것입니다.

## 1. 인터페이스란

인터페이스는 크로스 L1 가치 적립 프로토콜(이하 "프로토콜")을 구성하는 공개 블록체인 데이터와 오픈소스 스마트 컨트랙트를 보여 주는 읽기 전용 창입니다. 인터페이스는 자산을 보관하지 않고, 사용자를 대신해 거래를 실행하지 않으며, 어떤 컨트랙트에 대한 제어권도 제공하지 않습니다.

## 2. 조언이 아님

인터페이스의 어떤 내용도 금융, 투자, 법률, 세무 조언이 아닙니다. 시뮬레이션 모드의 수치는 가상의 네트워크를 사용한 모델에서 나온 것으로, 예시일 뿐입니다.

## 3. 오픈소스 소프트웨어

프로토콜의 스마트 컨트랙트는 MIT 라이선스에 따라 "있는 그대로" 제공되며 어떠한 보증도 없습니다. 스마트 컨트랙트에는 버그가 있을 수 있으며, 이용에 따른 위험은 사용자가 부담합니다.

## 4. 사용자의 책임

사용자는 적용되는 법률을 준수하고, 자신의 키를 안전하게 관리하며, 서명 전에 모든 거래를 확인할 책임이 있습니다.

## 5. 보증 없음 및 책임 제한

법이 허용하는 최대 범위에서 인터페이스와 프로토콜은 보증 없이 제공되며, 기여자는 그 이용으로 발생한 어떠한 손실에도 책임을 지지 않습니다.

## 6. 독립성

CLVAP는 독립적인 생태계 프로젝트입니다. Ava Labs, Inc. 또는 Avalanche Foundation과 제휴하지 않았으며, 그들의 승인이나 운영을 받지 않습니다. "Avalanche"와 "AVAX"는 설명 목적으로 사용합니다.

## 7. 변경

본 약관은 업데이트될 수 있습니다. 업데이트 후에도 인터페이스를 계속 이용하면 새 약관에 동의한 것으로 봅니다.

=== legal/privacy.md ===
---
title: 개인정보 처리방침
---
# 개인정보 처리방침

_최종 업데이트: 2026년 12월 9일_

CLVAP 인터페이스는 가능한 한 적은 정보를 수집하도록 만들어졌습니다.

## 수집하지 않는 정보

- 계정이나 지갑 서명을 수집하지 않습니다
- 분석, 광고, 추적용 쿠키를 사용하지 않습니다
- 핑거프린팅을 하지 않습니다

## 기기에 저장되는 정보

- 브라우저 로컬 저장소의 **테마 설정**(`clvap-theme`)과 **언어 설정**(`clvap-lang`). 선택한 내용을 기억하는 데에만 사용합니다.

## 지원 요청

지원 양식으로 문의하시면, 입력하신 이름, 이메일 주소, 프로젝트, 메시지와 요청 제한을 위한 IP 주소를 받습니다. 이 정보는 문의에 답변하고 양식의 남용을 막는 데에만 사용합니다. 티켓은 팀의 비공개 지원 채널로 전달되고 지원 수신함에 보관됩니다.

## 네트워크 요청

데이터를 표시하기 위해 브라우저는 RPC 엔드포인트(로컬 모드에서는 직접 운영하는 노드)에 공개 블록체인 데이터를 요청합니다. 해당 제공자는 자체 정책에 따라 요청을 기록할 수 있습니다. 글꼴과 코드는 인터페이스와 함께 제공되며, 제3자 CDN을 사용하지 않습니다.

## 변경

본 방침이 변경되면 위의 날짜를 업데이트합니다.

=== legal/risk.md ===
---
title: 위험 고지
---
# 위험 고지

_최종 업데이트: 2026년 12월 8일_

CLVAP에 참여하거나 의존하는 데에는 위험이 따릅니다. 주의 깊게 읽어 주세요.

- **스마트 컨트랙트 위험.** 컨트랙트에 아직 발견되지 않은 취약점이 있을 수 있습니다. 독립 감사가 끝날 때까지는 프로토콜을 실험적인 것으로 간주하세요.
- **상호 운용성 위험.** CLVAP는 Avalanche ICM, Teleporter, ICTT에 의존합니다. 이 시스템이나 릴레이어에 장애가 생기면 전달이 지연되거나 경로가 바뀔 수 있습니다. 거부된 전달은 트레저리로 돌아갑니다.
- **오라클 위험.** USD 수치는 Chainlink에 의존합니다. 오래된 데이터는 $0으로 기록되며 가치 흐름에는 영향을 주지 않습니다.
- **리퀴드 스테이킹 위험.** 스테이킹된 AVAX는 제3자 리퀴드 스테이킹 토큰(메인넷은 sAVAX)으로 보유되며 해당 프로토콜의 위험을 안고 있습니다.
- **거버넌스 위험.** 탈취된 멀티시그가 해로운 작업을 예약할 수 있습니다. 타임락 지연은 커뮤니티가 대응할 수 있도록 존재합니다.
- **소각은 되돌릴 수 없습니다.** C-Chain 블랙홀로 보낸 AVAX는 누구도 되찾을 수 없습니다.
- **규제 위험.** 크로스체인 가치 이전의 법적 취급은 관할권마다 다르며 바뀔 수 있습니다.
