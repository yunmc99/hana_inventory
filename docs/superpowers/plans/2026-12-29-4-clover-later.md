# 4단계 Clover 연동 (나중에) Implementation Plan

> **For agentic workers:** 의뢰인이 시작하자고 하기 전에는 만들지 않는다. 시작할 때 superpowers:writing-plans로 이 문서를 자세한 단계로 다시 쓴다. 지금 적어 두는 것은 순서와 이미 확인한 사실이다.

**Goal:** 계산대에서 팔리면 1분 안에 앱의 재고가 줄어든다.

**Architecture:** 앱의 묶음, 가격, 발주, 입고는 그대로 둔다. 서버에 Clover를 읽고 쓰는 부분 하나를 더하고, 팔린 개수는 1단계의 `changeStock()`에 이유 `sale`로 넣는다. 화면은 설정의 연결 상태와 비교 화면만 늘어난다.

**Spec:** [`docs/superpowers/specs/2026-12-29-mart-inventory-app-design.md`](../specs/2026-12-29-mart-inventory-app-design.md) 5번의 "나중에 Clover를 붙일 때"

## 시작하기 전에 필요한 것

| 필요한 것 | 누가 | 없으면 |
|---|---|---|
| 요금제가 상품과 재고 API를 지원하는지 | 매장에서 확인 | 시작할 수 없다 |
| 매장 전용 API 토큰 (상품과 재고 읽기·쓰기, 주문 읽기) | 매장에서 만듦 | 가짜 서버로 만들 수는 있지만 끝낼 수 없다 |
| 재고 0인 상품을 한 번 더 팔면 어떻게 되는지 | 매장에서 상품 하나로 시험 | 아래 "재고 0 문제"를 못 정한다 |

토큰은 서버 환경변수에만 둔다.

## 확인한 사실 (2026-12-29, docs.clover.com)

- 재고 읽기: `GET /v3/merchants/{mId}/item_stocks`. 쓰기: `PUT /v3/merchants/{mId}/item_stocks/{itemId}`에 `quantity`. **더하기는 없고 마지막 숫자로 덮어쓴다.**
- 상품 고치기(`POST …/items/{itemId}`)로는 재고를 못 바꾼다.
- 너무 자주 부르면 429가 온다. 1초 쉬고, `retry-after`가 있으면 그만큼 쉰다.
- Clover 상품에는 바코드 칸이 하나다. 그래서 앱의 상품 하나가 Clover 상품 여러 개와 이어진다.
- 상품, 재고, 카테고리, 주문은 Clover가 매장(merchantId)마다 자기 쪽에 저장한다. 앱은 그 데이터베이스에 직접 들어가지 못하고 API로만 읽고 쓴다([데이터 모델](https://docs.clover.com/dev/docs/clover-data-model)).

2026-12-30에 더 확인한 것:

- `quantity`는 음수도 된다([재고 문서](https://docs.clover.com/dev/docs/managing-item-availability)). 그래도 0개에서 팔 때 어떻게 되는지는 매장에서 시험한다.
- 토큰 하나에 1초 16번, 동시에 5개까지다([호출 제한](https://docs.clover.com/dev/docs/api-usage-rate-limits)). 상품 목록은 한 번에 100개씩 나눠 온다([재고 FAQ](https://docs.clover.com/dev/docs/inventory-faqs)).
- 매장 하나만 쓰는 연동이면 매장이 만든 토큰을 쓰면 된다고 [토큰 FAQ](https://docs.clover.com/dev/docs/oauth-and-tokens-faqs)에 있다. 그런데 [다른 문서](https://docs.clover.com/dev/docs/generate-a-test-api-token)는 진짜 매장에서는 OAuth 토큰을 쓰라고 한다. **시작하기 전에 Clover에 물어본다.**
- 바뀔 때마다 알려주는 웹훅(webhook)은 개발자 앱을 만들어야 쓸 수 있다([웹훅](https://docs.clover.com/dev/docs/webhooks)). 첫 버전은 1분마다 읽는다.
- 카테고리와 하위 카테고리도 API로 만들고 고칠 수 있다([카테고리](https://docs.clover.com/dev/docs/managing-categories)). 첫 버전에서는 맞추지 않는다. 앱의 카테고리는 앱에서만 쓴다.

## 순서

### Task 1: 가짜 Clover 서버와 연결

`CloverClient { items(), stocks(), setStock(itemId, quantity), createItem(…) }`를 만들고, 429, 느린 답, 끊김, 음수 재고를 흉내 내는 가짜 서버로 시험한다. 표 `clover_item(clover_id pk, barcode_key null, product_id null, stock, read_at)`.

### Task 2: 상품 잇기

바코드가 같으면 잇는다. 남은 것은 이름이 비슷한 것을 권하고 사람이 고른다. 판매가는 Clover 값을 가져온다. **끝나는 기준:** 안 이어진 상품이 몇 개인지 보이고, 안 이어진 상품도 지금처럼 앱에서 그대로 쓸 수 있다.

### Task 3: 첫 비교

앱 숫자와 Clover 숫자(이어진 Clover 상품의 합)가 다른 상품을 보여주고 "앱 숫자로", "클로버 숫자로", "직접 세기" 중에 고른다. 화면은 캔버스 "안 쓰는 시안"의 `첫 재고 확인, 클로버 숫자와 비교`를 쓴다.

### Task 4: 읽기만 켜기

1분마다, 앱이 열려 있으면 15초마다 읽는다. 지난번에 읽은 숫자와의 차이를 `changeStock({ add, reason: 'sale' })`로 넣는다. 우리가 쓴 숫자 때문에 생긴 차이는 빼고 센다. 일주일 동안 쓰기 없이 돌려서 앱과 매장이 맞는지 본다. **Review Focus:** 읽기가 한 시간 끊겼다가 다시 이어질 때, 계산대에서 재고를 손으로 고쳤을 때, 환불로 늘어났을 때.

### Task 5: 쓰기 켜기

입고와 개수 고치기를 Clover에도 쓴다. 쓰기 직전에 읽고, 더한 값을 쓰고, 다시 읽어 확인한다. 실패한 것만 다시 시도한다. 바코드가 여러 개인 상품은 어느 Clover 상품에 더할지 거래처 상품마다 정해 둔다. 새 상품은 Clover에도 등록하고, 이때는 판매가와 세금 여부를 꼭 묻는다. 끊겼을 때의 화면은 `클로버가 끊겼을 때`를 쓴다.

### 재고 0 문제

묶음 안에서 한 바코드는 0개, 다른 바코드는 20개일 수 있다. 0개인 쪽이 계산대에서 팔릴 때 Clover가 하는 일에 따라 다르다.

| Clover의 동작 | 앱의 처리 |
|---|---|
| -1로 기록한다 | 합계가 맞는다. 위 순서 그대로 쓴다. |
| 0에서 멈춘다 | 합계가 실제보다 많아진다. 판매 기록(orders)을 읽어 계산한다. |
| 팔 수 없다고 막는다 | 묶인 상품은 Clover의 자동 판매 중지(auto-manage)를 끈다. |

## 토큰이 안 나올 때

Clover 관리 화면에는 상품별 판매 개수를 보는 "Item and Service sales" 리포트가 있고 판매 자료를 파일로 받을 수 있다([공식 문서](https://docs.clover.com/dev/docs/merchant-dashboard-and-reports-faqs)). 이 파일을 앱에 올려서 팔린 개수를 한 번에 빼는 방법이 있다. 파일에 바코드가 들어 있는지는 진짜 파일을 받아서 확인해야 한다. 의뢰인이 원하면 1단계 뒤에 끼워 넣는다.
