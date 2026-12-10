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
