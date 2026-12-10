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
