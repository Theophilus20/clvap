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

테스트 스위트는 57개입니다. 유닛, 엔드투엔드, 공격 시나리오, 퍼즈, 불변식 테스트와 함께, 리시버의 최악의 비용을 약 907k 가스로 고정하는 가스 테스트가 있습니다.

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
