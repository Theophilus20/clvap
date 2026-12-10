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
