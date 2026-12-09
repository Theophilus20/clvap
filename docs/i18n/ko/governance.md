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
