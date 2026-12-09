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
