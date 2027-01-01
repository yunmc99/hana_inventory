# 이력서와 면접 준비

이 프로젝트를 이력서에 쓰고 면접에서 설명하기 위한 문서다. 답은 모두 이 저장소의 코드와 시험 결과에서 가져왔다. 숫자는 2027-01-01 기준이다.

기능을 더하거나 구조를 바꾸면 이 문서도 같이 고친다. 맨 아래 [다음에 채울 것](#8-다음에-채울-것)에 빈칸을 모아 두었다.

1. [이력서에 쓸 문장](#1-이력서에-쓸-문장)
2. [30초 소개](#2-30초-소개)
3. [구조와 기술을 고른 이유](#3-구조와-기술을-고른-이유)
4. [자신 있게 말할 이야기 여덟 개](#4-자신-있게-말할-이야기-여덟-개)
5. [기술 질문](#5-기술-질문)
6. [어려운 질문](#6-어려운-질문)
7. [면접 전에 해 볼 것](#7-면접-전에-해-볼-것)
8. [다음에 채울 것](#8-다음에-채울-것)

## 1. 이력서에 쓸 문장

**English**

> **Grocery Inventory & Purchasing App** (beta in development)
> React Native (Expo), TypeScript, Fastify, PostgreSQL, ONNX Runtime, Docker, GitHub Actions
>
> - Turned the needs of a Korean grocery store with seven suppliers into a working app for stock, purchase orders and invoice receiving, directing an AI coding agent through written specs, plans and test-first builds.
> - Chose free on-server OCR over a paid AI API. On the 17 real invoices used to tune it (317 lines), 96% of lines were read fully right and every wrong or unread line was flagged for a person to check.
> - Cut the time to read ten invoice pages from about six minutes to one (measured locally) without leaving the free hosting tier, by profiling, moving to a newer model and giving OCR a service of its own that scales to zero.
> - Kept stock counts correct when several phones write at once, using PostgreSQL row locks, a movement ledger, a database trigger and idempotent requests.
> - Covered the app with 737 automated tests, including integration tests on real PostgreSQL and Playwright browser tests, run on every push.

**한국어**

> **한인 마트 재고·발주 앱** (베타 개발 중)
>
> - 거래처 7곳에서 물건을 받는 마트의 요구를 정리해 재고, 발주, 입고 앱으로 만들었다. 설계서와 계획을 먼저 쓰고 AI 코딩 도구에 테스트부터 만들게 했다.
> - 돈 드는 AI 대신 서버에서 무료로 도는 글자 인식(OCR)을 골랐다. 조정에 쓴 진짜 invoice 17장(317줄)에서 96%를 정확히 읽었고, 틀리거나 못 읽은 줄은 모두 사람에게 물었다.
> - invoice 10장 읽는 시간을 6분쯤에서 1분으로 줄였다(내 컴퓨터에서 잰 값). 어디가 느린지 재고, 새 모델로 바꾸고, 글자 인식만 부를 때 켜지는 서버로 떼어 냈다. 비용은 그대로 0원이다.
> - 여러 휴대폰이 동시에 고쳐도 재고가 틀리지 않게 했다. PostgreSQL 행 잠금, 재고 기록, 데이터베이스 트리거, 한 번만 처리하는 요청을 썼다.
> - 자동 테스트 737개를 코드를 올릴 때마다 돌린다.

설명할 수 있는 줄만 남긴다. 면접관은 이력서의 모든 줄을 물어볼 수 있다.

**아직 쓰면 안 되는 말**

| 쓰면 안 되는 말 | 까닭 |
|---|---|
| "invoice 10장을 20초에 읽는다" | 읽는 서버 네 대를 한꺼번에 켠 것은 아직 재지 못했다. 잰 것은 한 대로 59초다 |
| "매장에서 쓰고 있다", "시간을 몇 % 줄였다" | 아직 매장에서 쓰지 않았고 잰 적이 없다 |
| "정확도 96%"만 따로 | 읽는 방법을 조정한 invoice로 잰 값이다. 처음 보는 invoice에서는 낮을 수 있다 |
| "앱 스토어에 출시했다", "클라우드에서 운영한다" | 아직 올리지 않았다. 올리는 스크립트와 [안내서](deploy.md)까지 있다 |
| "Clover POS와 연동했다" | 계획만 있다 |
| "OCR 모델을 만들었다" | 이미 있는 모델(PP-OCRv6)을 썼다. 만든 것은 글자를 invoice 줄로 바꾸고 검사하는 부분이다 |

## 2. 30초 소개

**English**

> It's an inventory and purchasing app for a Korean grocery store. The store buys the same product from several suppliers under different names, codes and barcodes, so nobody could easily see how many were left or who was cheaper. The app groups those into one product, compares each supplier's last price, emails purchase orders, and reads paper invoices with free OCR to update stock and prices. The part I like most is the safety: if a number on an invoice doesn't add up, the app asks a person instead of guessing.

**한국어**

> 한인 마트를 위한 재고와 발주 앱이에요. 같은 상품을 여러 거래처에서 다른 이름, 코드, 바코드로 사다 보니 몇 개 남았는지, 어디가 더 쌌는지 알기 어려웠어요. 앱이 이걸 상품 하나로 묶고, 거래처별 마지막 가격을 비교하고, 발주 이메일을 보내고, 종이 invoice를 무료 글자 인식으로 읽어 재고와 가격을 바꿔요. 제일 신경 쓴 건 안전이에요. invoice의 숫자가 안 맞으면 앱이 짐작하지 않고 사람에게 물어요.

## 3. 구조와 기술을 고른 이유

```mermaid
flowchart LR
    A["휴대폰 앱<br>React Native (Expo)"] -- "REST API" --> B["서버<br>Node.js + Fastify"]
    B --> C[("PostgreSQL 17")]
    B -- "사진, PDF" --> D["읽는 서버, 많아야 4대<br>OCR (ONNX Runtime)"]
    D -- "글자와 자리" --> B
    B -- "발주서" --> E["이메일 (SMTP)"]
    C --> F["매일 백업"]
    G["공통 계산<br>packages/core"] -.- A
    G -.- B
```

| 기술 | 왜 골랐나 | 다른 선택지 |
|---|---|---|
| React Native (Expo) | 코드 하나로 안드로이드와 아이폰 앱이 된다. 카메라와 바코드 스캔을 휴대폰 기능으로 쓴다 | Swift와 Kotlin은 같은 앱을 두 번 만든다. 같은 코드를 웹으로도 뽑아서, 스토어에 올리기 전에는 홈 화면에 까는 웹 앱(PWA)으로 보여 준다 |
| TypeScript, monorepo | 앱과 서버가 가격과 박스 계산 코드를 같이 쓴다. 양쪽 숫자가 어긋나지 않는다 | 저장소를 나누면 계산을 두 번 만든다 |
| Fastify | 작고, 네트워크 없이 요청을 시험할 수 있다(`app.inject`) | Express도 된다. NestJS는 이 크기에 무겁다 |
| PostgreSQL | 재고, 가격, 발주가 한 번에 같이 바뀌어야 해서 트랜잭션(transaction)과 제약(constraint)이 필요하다 | MongoDB는 관계가 많은 이 자료에 덜 맞는다 |
| ORM 없이 SQL | 잠금과 "거래처별 마지막 가격" 같은 질의를 그대로 적고 읽을 수 있다 | Prisma는 편하지만 이런 질의는 결국 SQL로 쓴다 |
| PP-OCRv6 + ONNX Runtime | 무료이고, invoice가 다른 회사로 나가지 않는다 | 유료 AI나 Google Vision. 양이 늘면 돈이 들고 사진을 밖으로 보낸다 |
| Google Cloud Run + Supabase (올릴 곳) | 서버는 부를 때만 켜져서 매장 하나는 무료 한도 안이다. 글자 인식에 필요한 메모리와 CPU도 준다. 데이터베이스는 늘 켜져 있고 500MB까지 무료다 | 늘 켜 두는 서버(VPS)는 매달 돈이 든다. Cloudflare Workers는 메모리가 작아 이 글자 인식을 못 돌린다 |

표(table)는 21개다. 중심은 `product`(상품)이고, 상품 하나에 `barcode`(바코드)와 `supplier_item`(거래처마다의 코드와 이름)이 여러 개 붙는다. 이 모양 하나로 묶기, 가격 비교, 스캔이 모두 풀린다.

## 4. 자신 있게 말할 이야기 여덟 개

문제, 고른 것, 결과 순서로 1~2분 안에 말한다. 여덟 개 중 두세 개만 완전히 자기 것으로 만들어도 충분하다.

코드는 AI 도구가 썼다([6번](#6-어려운-질문)). 그래서 "내가 짰다"가 아니라 "이렇게 만들었고, 까닭은 이렇다"고 말한다. 코드를 읽고 직접 돌려 본 이야기만 쓴다.

### 이야기 1. 종이 invoice를 돈 안 들이고 읽기

- **문제:** 거래처마다 invoice 모양이 다르고, 종이가 휘거나 접혀 있다. 유료 AI는 매장이 매달 돈을 내야 한다.
- **고른 것:** 글자 인식은 무료 모델로 하고, 글자를 상품 줄로 바꾸는 일은 이 프로젝트의 코드로 한다.
  1. 모델이 글자와 자리를 찾는다.
  2. 긴 글자들의 기울기에 곡면을 맞춰(weighted least squares) 휜 종이를 편다.
  3. 상품코드가 있는 곳을 줄의 시작으로 보고, 칸 제목과 자리로 수량, 단가, 금액을 나눈다.
  4. 수량 × 단가 = 금액인지, 줄의 합이 총액인지 검사한다. 안 맞으면 묻는다.
- **결과:** 진짜 invoice 17장, 317줄에서 304줄(95.9%)이 다 맞았고 말없이 틀린 줄은 0개였다. CPU 4개에서 한 장에 4~7초 걸린다.
- **꼭 같이 말할 것:** 이 17장으로 읽는 방법을 조정했다. 9장을 처음 읽혔을 때는 말없이 틀린 줄이 1개 있었고, 5장은 거의 모든 줄을 물어봤다. 그걸 고친 뒤에 다시 잰 값이다.
- **코드:** [`invoice-lines.ts`](../packages/core/src/invoice-lines.ts), [`invoice-read.ts`](../packages/core/src/invoice-read.ts), [`invoice-check.ts`](../packages/core/src/invoice-check.ts), [시험 결과](read-test.md)
- **In English:** "The goal was never to be silently wrong, not to get the highest accuracy. Asking a person costs a few seconds. A wrong stock count costs trust."

### 이야기 2. 두 사람이 동시에 고쳐도 안 틀리는 재고

- **문제:** 휴대폰 두 대가 재고 10개를 동시에 읽고 각각 1개를 더하면, 둘 다 11을 저장해서 하나가 사라진다(lost update).
- **고른 것:**
  - 재고를 바꾸는 코드는 `changeStock()` 하나뿐이다. 상품 행을 `select … for update`로 잠그고 바꾼다.
  - 바뀔 때마다 `stock_movement`에 전, 후, 이유를 한 줄 남긴다(ledger).
  - 재고 숫자가 마지막 기록과 다르면 데이터베이스 트리거(trigger)가 저장을 막는다. 누가 실수로 SQL을 직접 써도 막힌다.
  - 화면은 "1개 더하기"와 "10개로 맞추기"를 다른 요청으로 보낸다.
- **결과:** 두 휴대폰이 동시에 1씩 20번 더하면 정확히 20이 늘어나는 테스트가 있다.
- **코드:** [`stock/change.ts`](../server/src/stock/change.ts), [`001_base.sql`](../server/migrations/001_base.sql)의 `check_stock`
- **In English:** "There is one code path that changes stock, it locks the row, and the database itself rejects a count that has no matching ledger entry."

### 이야기 3. 발주 이메일을 두 번 보내지 않기

- **문제:** 매장 와이파이가 끊기면 버튼을 다시 누른다. 발주 이메일이 두 번 가면 물건이 두 배로 온다. 이메일은 되돌릴 수 없다.
- **고른 것:**
  - 요청마다 앱이 고유 번호(UUID)를 붙인다. 서버는 처리한 번호와 답을 저장하고, 같은 번호가 또 오면 일하지 않고 그 답을 돌려준다(idempotency key).
  - 이메일은 트랜잭션 밖에서 보낸다. 먼저 발주를 "보내는 중"으로 저장하고, 보낸 뒤에 "보냄"으로 바꾼다.
  - 메일 서버가 편지를 받고 답만 안 했으면 실패가 아니라 "갔는지 모름"이다. 자동으로 다시 보내지 않고 사람이 고른다.
- **결과:** 같은 요청 두 번, 두 휴대폰의 동시 발주, 보내는 중에 꺼진 서버를 테스트로 확인한다. 이메일은 한 통만 간다.
- **코드:** [`once.ts`](../server/src/once.ts), [`orders/send.ts`](../server/src/orders/send.ts), [`mail.ts`](../server/src/mail.ts)
- **In English:** "Exactly-once delivery isn't possible over email, so the app admits the uncertainty: an order is sent, failed, or unsure. Only a person can resolve unsure."

### 이야기 4. 이름과 코드가 다른 같은 상품 찾기

- **문제:** 거래처마다 이름, 코드, 바코드가 다르고, 사진에서는 `O`와 `0`이 똑같아 보인다.
- **고른 것:** 확실한 것부터 차례로 본다.
  1. 상품코드가 같으면 그 상품이다. `O/0`, `I/1`, `S/5`, `B/8`, `Z/2`는 같은 글자로 보고 비교하되, 맞는 것이 하나뿐일 때만 정한다.
  2. 바코드는 모두 14자리(GTIN-14)로 바꿔 비교한다. 박스와 낱개 바코드는 첫 자리와 끝 자리만 다르다는 규칙도 쓴다.
  3. 그래도 모르면 점수를 매긴다. 이름은 두 글자씩 잘라 겹치는 정도(bigram Dice coefficient)를 보고, 규격, 박스 개수, 가격, 발주 여부를 더하거나 뺀다.
  4. 비슷한 상품을 많아야 5개 보여 주고 사람이 고른다. 짐작으로 묶지 않는다.
- **결과:** 거래처 품목 1,573개로 맞춰 봤다. 모르는 코드로 적힌 줄 166개 중 159개(95.8%)에서 맞는 상품이 첫 번째로 나왔다. 가중치도 이 자료로 정했다.
- **코드:** [`alike.ts`](../packages/core/src/alike.ts), [`text.ts`](../packages/core/src/text.ts), [`barcode.ts`](../packages/core/src/barcode.ts), [`match.ts`](../server/src/invoices/match.ts)
- **In English:** "A wrong automatic merge corrupts two products' stock and prices, so the algorithm only ranks candidates and a person confirms."

### 이야기 5. GitHub에서만 실패하던 테스트

- **문제:** 개발 환경에서는 다 통과하는데 GitHub Actions에서만 가끔 브라우저 테스트가 실패했다.
- **찾은 방법:** GitHub의 컴퓨터는 CPU가 적다. CPU를 2개로 묶어(`taskset`) 똑같이 만드니 33개 중 3개가 실패했다. 테스트마다 글자 인식 프로세스를 따로 켜서, 하나가 사진을 읽는 동안 나머지가 CPU를 못 받고 있었다.
- **고친 것:** 모든 테스트가 읽기 프로세스 두 개(사진용, PDF용)를 같이 쓰게 했다. 테스트를 끄거나 빼지 않았다.
- **결과:** CPU 2개에서도 123개가 모두 통과한다.
- **코드:** [`e2e/serve.ts`](../e2e/serve.ts), 고친 커밋은 `baa5318`
- **In English:** "The CI failure was reproduced locally by limiting the CPUs before anything was changed, so we knew the fix addressed the cause."

### 이야기 6. 부를 때만 켜지는 서버에서 30초짜리 일 하기

- **문제:** Cloud Run은 열린 요청이 없으면 CPU를 거의 안 준다. 그래서 무료에 가깝다. 그런데 invoice 읽기는 휴대폰에 답을 먼저 보내고 뒤에서 20~40초 일한다. 그대로 올리면 읽다가 멈춘다.
- **고른 것:**
  - 읽는 동안 서버가 자기 주소로 요청 하나를 보내서 열어 둔다. 다 읽으면 닫는다. 늘 켜 두거나 작업 줄(queue) 서비스를 붙이지 않아도 된다.
  - 무료 데이터베이스가 한 달에 보내는 양은 5GB다. 재 보니 상품 목록 화면 하나가 한 시간에 60MB를 읽었다. 데이터베이스의 변경 번호(`pg_current_snapshot`)를 ETag로 써서, 바뀐 것이 없으면 목록을 읽지 않고 304로 답한다.
  - 매일 백업이 사진까지 보내면 두 달쯤 뒤에 한도를 넘는다고 계산했다. 사진을 데이터베이스 밖(Cloud Storage)으로 뺐다.
- **결과:** 열린 요청이 없으면 컨테이너를 얼리는 중계기를 만들어 시험했다. 휴대폰은 0.02초 만에 답을 받았고, 아무도 묻지 않아도 사진 한 장을 22초에 끝까지 읽은 다음 얼었다. 안 바뀐 목록은 331KB에서 0이 됐다.
- **꼭 같이 말할 것:** 진짜 Cloud Run이 아니라 내 컴퓨터에서 흉내 낸 시험이다. 올린 뒤에 진짜 숫자로 바꾼다.
- **코드:** [`awake.ts`](../server/src/invoices/awake.ts), [`unchanged.ts`](../server/src/unchanged.ts), [`files/store.ts`](../server/src/files/store.ts), [`deploy/google.sh`](../deploy/google.sh)
- **In English:** "The platform only gives CPU while a request is open, so the server holds one request to itself while it reads. We proved it by freezing the container whenever no request was open."

### 이야기 7. 돈을 더 안 쓰고 여섯 배 빠르게 읽기

- **문제:** invoice 10장을 읽는 데 6분쯤 걸리는 셈이었다(CPU 1개에서 한 장에 25~42초). 물건을 받으면서 기다리기에는 길다. 그런데 돈은 한 푼도 더 낼 수 없었다.
- **찾은 방법:** 먼저 어디서 시간이 가는지 쟀다. 글자를 알아보는 일이 65%, 글자 자리를 찾는 일이 25%였다.
- **고른 것:**
  - **일을 줄였다.** 더 새롭고 작은 모델(PP-OCRv6)로 바꾸고, 사진 크기와 묶어서 읽는 방법을 하나씩 바꿔 가며 쟀다. 한 장에 드는 CPU 시간이 절반이 됐고, 정확도는 94.0%에서 95.9%로 올랐다.
  - **나눠서 했다.** 글자 인식만 CPU 4개짜리 다른 Cloud Run 서비스로 뗐다. 한 대가 한 장씩, 많아야 네 대가 같이 읽는다. 무료 한도는 CPU가 일한 시간으로 세므로, 네 대가 1분 일하나 한 대가 4분 일하나 같다.
  - 무거운 일이 빠진 앱 서버는 메모리를 3GB에서 1GB로 줄였다. 무료 시간이 33시간에서 50시간으로 늘었다.
- **결과:** 올릴 때와 같은 크기의 컨테이너에서 10장이 59초에 끝났다. 읽는 서버 한 대로 잰 값이고, 네 대면 더 짧아진다.
- **버린 것:** 사진을 더 줄이면(960픽셀) 20% 빨라지지만 맞은 줄이 세 개 줄어서 안 썼다. 글자 줄을 여러 개 묶어 읽는 것(batching)은 빠를 것 같았지만, 짧은 줄까지 긴 줄에 맞춰 읽느라 CPU에서는 오히려 느렸다.
- **꼭 같이 말할 것:** 내 컴퓨터에서 잰 값이다. 진짜 Cloud Run의 숫자는 올린 뒤에 채운다.
- **코드:** [`remote.ts`](../server/src/invoices/ocr/remote.ts), [`service.ts`](../server/src/invoices/ocr/service.ts), [`reading.ts`](../server/src/invoices/reading.ts), [`recognize.ts`](../server/src/invoices/ocr/recognize.ts)
- **In English:** "I profiled first. A newer model halved the CPU time per page, and because the platform bills CPU-seconds, spreading pages over four instances made it faster at no extra cost."

### 이야기 8. 스토어 없이 폰에서 바코드 읽기

- **문제:** 스토어에 올리기 전에 아이폰과 안드로이드에서 바로 보여 줘야 했다. 웹 앱은 그게 되지만, 아이폰 브라우저에는 바코드를 읽는 기능(BarcodeDetector)이 없다. 쓰던 카메라 라이브러리(expo-camera)의 웹 버전은 낮은 해상도로 카메라를 열고, 찾은 자리를 잘못 계산하고, 읽는 프로그램을 다른 회사 서버에서 받아 왔다.
- **고른 것:**
  - 웹의 카메라 화면만 직접 만들었다. C++로 된 zxing을 WebAssembly로 돌리고, 파일은 우리 서버가 보낸다. 스캔을 처음 열 때만 받는다.
  - 기울기를 바꿔 가며 쟀더니 30도부터 못 읽었다. 막대를 반듯한 줄로만 찾기 때문이다. 영상을 한 번은 그대로, 한 번은 45도 돌려서 보게 했다.
  - 아이폰 브라우저는 1,677만 픽셀(4096×4096)보다 큰 그림판(canvas)을 비워 버린다. 요즘 아이폰 사진은 2,400만 픽셀이라, 처음부터 작은 크기로 그리게 했다.
- **결과:** 0도부터 90도까지, 그리고 135도에서 상품과 박스 바코드가 모두 읽힌다. 한 번 보는 데 내 컴퓨터에서 0.01초쯤이다. 테스트는 바코드가 나오는 영상을 만들어 브라우저의 가짜 카메라로 틀고, 아이폰의 그림판 한도를 흉내 내서 확인한다.
- **꼭 같이 말할 것:** 진짜 아이폰과 안드로이드에서 재지는 않았다.
- **코드:** [`useBars.ts`](../app/src/scan/useBars.ts), [`looks.ts`](../app/src/scan/looks.ts), [`shrink.web.ts`](../app/src/photo/shrink.web.ts), [`camera.spec.ts`](../e2e/camera.spec.ts)
- **In English:** "iPhone browsers can't read barcodes, so I run ZXing as WebAssembly. Measuring tilted barcodes showed it failed from 30 degrees, so every second frame is turned by 45."

## 5. 기술 질문

### 데이터베이스

**왜 `for update`(비관적 잠금)를 썼나? 낙관적 잠금(optimistic locking)은?**
트랜잭션이 짧고 휴대폰이 몇 대뿐이라 기다리는 시간이 거의 없다. 낙관적 잠금은 부딪힐 때마다 다시 시도하는 코드가 필요하다. 같은 행에 몰리는 사용자가 아주 많아지면 다시 생각한다.

**두 사람이 같은 카테고리를 고치면?**
화면을 열어 놓고 고치는 동안은 잠글 수 없으니, 여기는 낙관적 방식이다. 앱은 바꾼 칸만 보내서 한 사람은 이름, 한 사람은 그림을 고쳐도 둘 다 남는다. 세부 종류는 목록 전체가 한 덩어리라, 앱이 화면에서 보고 있던 목록을 같이 보낸다. 서버의 지금 목록과 다르면 `409`로 거절하고 다시 열게 한다. 처음에는 늘 전부 보내서, 늦게 저장한 쪽이 먼저 넣은 종류를 말없이 지웠다. 코드 검토에서 찾아 고쳤다.

**교착 상태(deadlock)는 어떻게 막나?**
여러 행을 잠글 때 언제나 같은 순서로 잠근다. 입고를 끝낼 때는 invoice, 거래처, 열린 발주, 상품 순서이고, 같은 종류 안에서는 id 순서다. [`finish.ts`](../server/src/invoices/finish.ts)의 `lockShop`에 있다. 그래도 엇갈리면 PostgreSQL이 하나를 취소한다(`40P01`). 취소된 것은 아무것도 저장되지 않았으므로 서버가 많아야 세 번 다시 한다. [`once.ts`](../server/src/once.ts)

**잠글 행이 아직 없으면?**
PostgreSQL의 advisory lock을 쓴다. 요청 번호는 처음 올 때 표에 행이 없고, 발주서 담기는 행 하나가 아니라 묶음 전체라서 이름으로 잠근다.

**재고를 기록에서 매번 더하지 않고 왜 따로 저장하나?**
목록에서 수백 개의 재고를 바로 보여야 한다. 대신 둘이 어긋날 위험이 생기므로 트리거로 막는다. 트리거는 커밋(commit)할 때 검사한다(`deferrable initially deferred`). 재고와 기록을 두 문장으로 쓰기 때문이다.

**재고 `null`과 0은 어떻게 다른가?**
`null`은 "아무도 안 셌다"이고 0은 "세었더니 없다"이다. 안 센 상품은 부족 알림에 넣지 않고, 물건이 들어와도 더하지 않는다. 몇 개에서 시작했는지 모르기 때문이다.

**돈은 왜 정수로 저장하나?**
소수(float)는 0.1 + 0.2가 0.3이 아니다. 낱개 가격이 $1.3125처럼 나와서 1센트로도 모자란다. 그래서 1달러를 10,000으로 적는다. `bigint`를 자바스크립트 숫자로 읽어도 약 9천억 달러까지 정확하다. [`money.ts`](../packages/core/src/money.ts)

**여러 개를 한꺼번에 옮긴 것을 어떻게 되돌리나?**
옮길 때 "어디에서 어디로, 어떤 상품"을 `undo` 표에 한 줄로 적는다. 되돌릴 때는 그 상품이 아직 옮긴 자리에 그대로 있을 때만 돌려놓는다. 그 사이에 다른 휴대폰이 또 옮긴 상품은 건드리지 않는다. 옛 상태를 통째로 덮어쓰면 남이 고친 것이 사라진다(lost update). [`undo.ts`](../server/src/undo.ts)

**상품을 지우면 지난 기록은?**
발주나 invoice에 나온 상품은 지우지 않고 판매 중지로 바꾼다(soft delete). 지난 발주서와 가격이 빈 상품을 가리키면 안 되기 때문이다. 기록이 없는 상품만 진짜로 지운다(hard delete). 지우는 순간에 발주가 들어올 수 있어서, 거래처 상품 행을 잠근 뒤에 기록이 있는지 본다. [`erase.ts`](../server/src/products/erase.ts)

**인덱스(index)는 어떻게 정했나?**
실제로 찾는 방법에 맞췄다. 마지막 가격은 `(supplier_item_id, on_date desc, created_at desc)`, 판매 중인 상품만 보는 목록은 부분 인덱스(partial index), 박스와 낱개 바코드는 가운데 12자리에 건 식 인덱스(expression index)다.

**검색은 빠른가?**
이름 검색은 `like '%…%'`라서 인덱스를 못 쓴다. 상품이 천 몇백 개라 지금은 괜찮다. 수만 개가 되면 `pg_trgm` 인덱스를 붙인다.

**사진을 왜 데이터베이스에 넣었나?**
컴퓨터 한 대에서 쓸 때는 서버 하나와 백업 하나로 끝나고, invoice와 사진이 같은 트랜잭션으로 저장되기 때문이다. 인터넷에 올릴 때는 데이터베이스의 한도가 작아서 사진만 파일 저장소에 둔다. 파일은 트랜잭션으로 못 묶으므로 행을 먼저 넣고 그 번호로 파일을 쓴다. 저장이 취소되면 주인 없는 파일이 남고, 청소가 한 달 뒤에 지운다. [`files/store.ts`](../server/src/files/store.ts)

**데이터베이스를 Neon에서 Supabase로 바꾼 까닭은?**
처음에는 안 쓸 때 꺼지는(scale-to-zero) Neon을 골랐다. 무료가 켜져 있는 시간으로 정해져서 가끔 쓰는 앱에 맞는다. 그런데 나중에 매장 계산대(Clover)를 1분마다 읽으면 꺼질 틈이 없어서 한 달 한도(약 400시간)를 넘는다. 한 달은 720시간이다. Supabase는 시간이 아니라 크기(500MB)로 센다. 표가 느는 속도를 재 보니 1년에 17MB, 판매 기록까지 하루 1,000줄씩 받으면 85MB쯤이라 몇 년은 들어간다. 올리기 전에 바꿔서 옮길 자료는 없었다.

**Supabase를 쓰면서 왜 Supabase의 기능은 안 쓰나?**
PostgreSQL로만 쓴다. 로그인과 규칙이 이미 서버에 있고, 재고와 기록이 한 트랜잭션으로 바뀌어야 해서 앱이 표를 바로 고치면 안 된다. 그래서 표를 인터넷으로 내주는 기능(Data API)은 끄고, 그 역할(`anon` 등)이 우리 표를 못 읽게 데이터베이스에서도 막았다. 덕분에 다른 PostgreSQL로 옮길 때 서버 코드는 거의 그대로다. [`007_only_our_server.sql`](../server/migrations/007_only_our_server.sql)

**Supabase만으로는 안 되나? Google Cloud가 왜 따로 필요한가?**
Supabase는 데이터베이스이고, 우리 서버 프로그램을 돌릴 컴퓨터는 아니다. 코드를 돌리는 기능(Edge Functions)이 있지만 메모리 256MB, CPU 2초가 한도다. invoice 한 장을 읽는 데는 메모리 1~1.3GB와 CPU 20초쯤이 든다. 그래서 메모리와 CPU를 고를 수 있는 Cloud Run에 둔다. 글자 인식은 따로 떼었으니 나머지를 Supabase로 옮길 수도 있지만, 그래도 컴퓨터는 하나 필요하고 서버를 다시 짜야 한다.

**정말 0원으로 운영되나? 어떻게 보장하나?**
매장 하나를 위한 앱이라 비용 0원이 조건이었다. 세 가지를 했다.
1. **어디에 쓰는지 쟀다.** 무거운 invoice 읽기가 아니라, 켜 둔 앱이 15초마다 묻는 일이 서버 시간을 더 쓴다. invoice 10장은 10분, 휴대폰 두 대를 하루 4시간씩 켜 두면 3시간쯤이다(계산한 값).
2. **서버를 줄였다.** 늘 부르는 앱 서버는 CPU 1개와 1GB로 작게 두고, 무거운 글자 인식은 invoice를 넣을 때만 켜지는 서버로 뗐다. 무료 시간은 25시간에서 50시간으로 늘었다.
3. **멈추게 했다.** 예산 알림은 이메일만 보낸다. Google Cloud의 spend cap은 정한 금액에서 서비스를 멈춘다. 이때 무료분도 정가로 세기 때문에, 무료 한도의 정가(서버 크기에 따라 4.5~4.8달러)를 계산해서 그 아래인 4달러로 정했다. 서버 크기를 바꾸면 이 계산이 맞는지 테스트가 확인한다.

대가는 한도에 닿으면 그달에 앱이 멈춘다는 것이다. 매장 주인에게는 예상 못 한 청구서보다 낫다고 보았다. 공격을 받으면 멈추기 전에 몇 달러가 나갈 수 있다는 것도 안다.

**RLS(Row Level Security)는 썼나?**
RLS는 "이 사용자는 이 행만 볼 수 있다"는 규칙을 데이터베이스에 두는 것이다. 앱이 데이터베이스에 바로 붙는 구조에서는 꼭 있어야 한다. 이 앱은 서버만 데이터베이스에 붙고 권한도 서버가 확인하므로, RLS에 기대지 않는다. 표의 주인으로 붙는 서버에는 RLS가 걸리지도 않는다. 그래도 켜 둔다. 규칙 없이 켜면 주인이 아닌 역할은 한 줄도 못 보므로, 누가 실수로 Data API를 열어도 막힌다(defense in depth). 켠 채로 저장, 백업, 되살리기가 되는 것을 확인했다.

**데이터베이스와 인터넷으로 잇는데 안전한가?**
암호로 잇는 것(TLS)만으로는 모자라다. 상대가 진짜인지도 봐야 한다(`verify-full`). Supabase는 인증서를 스스로 만들어서 컴퓨터가 원래 믿는 목록에 없다. 확인을 끄면 간단하지만, 그러면 중간에 끼어든 사람에게 비밀번호를 줄 수 있다. 공개된 루트 인증서를 저장소에 두고 그것으로 확인한다. 가짜 인증서를 단 서버를 만들어 거절하는 것을 봤다. [`db.ts`](../server/src/db.ts)

**표 구조는 어떻게 바꾸나?**
번호가 붙은 SQL 파일을 서버가 켜질 때 순서대로 한 번씩 실행한다. advisory lock으로 잠가서 서버 두 대가 같이 켜져도 한 번만 돈다. [`migrate.ts`](../server/src/migrate.ts)

### 백엔드

**글자 인식을 왜 따로 돌리나?**
Node.js는 자바스크립트를 한 번에 하나씩 처리해서(single thread), 무거운 계산이 끼면 모든 휴대폰이 기다린다. 메모리도 1GB 넘게 더 쓴다. 따로 띄우면 읽다가 죽어도 서버는 산다.
- **인터넷에서는 다른 서버가 읽는다.** 우리 서버가 Google이 준 신분증(ID token)을 붙여서 부르고, Cloud Run이 그것을 확인한 다음에만 들여보낸다. 바쁘다거나(429) 잠깐 안 된다는 답(5xx)이면 기다렸다 다시 묻고, 못 읽는 사진이라는 답(422)이면 다시 묻지 않는다. [`remote.ts`](../server/src/invoices/ocr/remote.ts)
- **컴퓨터 한 대에서는 다른 프로세스가 읽는다.** 3분이 넘으면 끄고, 1분 동안 할 일이 없으면 스스로 꺼져 메모리를 돌려준다. [`pool.ts`](../server/src/invoices/ocr/pool.ts)

두 가지가 같은 모양(`PageReader`)이라 나머지 코드는 누가 읽는지 모른다. 어느 쪽에도 데이터베이스 비밀번호를 넘기지 않는다.

**읽는 서버가 네 대인데 결과가 섞이지 않나?**
읽는 서버는 사진을 받아 글자를 돌려줄 뿐, 아무것도 저장하지 않는다(stateless). 저장은 앱 서버 한 대가 장마다 트랜잭션 하나로 한다. 저장하기 전에 그 사진이 아직 그 장의 사진인지 행을 잠그고 다시 보므로, 읽는 사이에 다시 찍거나 지웠어도 옛 결과가 들어가지 않는다. 모든 장이 끝난 다음에 한 번에 상품 줄로 합친다. [`reading.ts`](../server/src/invoices/reading.ts)

**읽는 중에 서버가 꺼지면?**
"읽는 중"이라는 상태와 사진이 데이터베이스에 있다. 서버가 다시 켜지면 안 읽은 장부터 이어서 읽는다.

**REST인 까닭은?**
앱 하나가 정해진 화면에서만 부른다. GraphQL의 자유로운 질의가 필요 없다.

**입력은 어떻게 검사하나?**
서버가 모든 입력을 Zod로 검사한다. 앱의 검사는 편하려고 있는 것이고, 믿는 것은 서버의 검사다. 이상한 값은 데이터베이스 제약에서 한 번 더 막힌다.

### 앱

**서버의 자료를 앱에서 어떻게 관리하나?**
React Query가 받아 두고 15초마다 다시 묻는다. 바뀐 것이 없으면 서버가 304로 답해서 목록을 다시 받지 않는다. WebSocket은 연결 관리가 필요하고 부를 때만 켜지는 서버를 계속 켜 두게 만든다. 휴대폰 몇 대에는 15초면 충분하다.

**인터넷이 끊기면?**
마지막 숫자는 보여 주고, 바꾸는 버튼은 막는다. 연결되면 화면의 숫자를 모두 새로 읽은 뒤에 푼다. 오프라인에서 고친 것을 나중에 합치면 남이 바꾼 재고를 덮을 수 있어서 일부러 안 넣었다. [`session.ts`](../app/src/api/session.ts)

**답을 못 받은 요청은?**
같은 요청 번호로 많아야 세 번 보낸다. 서버가 이미 처리했으면 처음 답이 돌아오므로 안전하다. [`client.ts`](../app/src/api/client.ts)

**네이티브 앱과 웹 앱은 무엇이 다른가?**
화면과 로직은 같은 코드다. 카메라, 사진 줄이기, 토큰 보관처럼 기기에 닿는 곳만 `.web.ts` 파일로 따로 둔다. 웹 앱은 스토어 심사 없이 바로 깔고 바로 고친다. 대신 아이폰에서는 진동이 없고, 다시 열 때 카메라 허락을 또 물을 수 있다.

### 보안

**비밀번호와 로그인은?**
비밀번호는 소금(salt)을 넣은 scrypt로 저장한다. 로그인 토큰은 무작위 32바이트이고, 데이터베이스에는 해시(SHA-256)만 있어서 표가 새어 나가도 로그인할 수 없다. 휴대폰에서는 키체인에 둔다. 5번 틀리면 10분 잠긴다.

**JWT를 안 쓴 까닭은?**
휴대폰을 잃어버리면 바로 끊을 수 있어야 한다. 토큰을 데이터베이스에서 확인하면 지우는 순간 끊긴다. JWT는 끝나는 시간까지 살아 있다. 요청마다 한 번 더 찾는 값은 이 크기에서 문제가 안 된다.

**SQL injection은?**
사람이 적은 값은 모두 `$1` 같은 자리로 넘긴다. SQL 글에 바로 붙이는 것은 코드에 적힌 조각뿐이다.

**공개 저장소인데 매장 정보는?**
진짜 invoice, 가격, 거래처 이름은 저장소에 없다. 테스트는 만든 자료로 하고, 진짜 자료로 잰 결과는 숫자만 적었다.

### 테스트와 배포

**테스트는 어떻게 나눴나?**

| 종류 | 개수 | 무엇을 |
|---|---:|---|
| 계산 (`packages/core`) | 110 | 바코드, 돈, invoice 읽기. 데이터베이스 없이 몇 초 |
| 서버 (`server`) | 369 | 진짜 PostgreSQL로 저장, 잠금, 동시 요청 |
| 앱 (`app`) | 100 | 화면과 요청 |
| 브라우저 (`e2e`) | 158 | 웹으로 뽑은 앱, 진짜 서버, 진짜 데이터베이스를 처음부터 끝까지 |

**왜 데이터베이스를 가짜(mock)로 안 했나?**
이 앱의 위험은 잠금, 트리거, 트랜잭션에 있다. 가짜로는 그것을 시험할 수 없다. 테스트 파일마다 새 데이터베이스를 만들어 서로 섞이지 않는다.

**시계와 이메일은?**
서버를 만들 때 밖에서 넣어 준다(dependency injection). 테스트에서는 가짜 시계와 메모리 우편함을 넣어서 "10분 뒤"를 바로 시험한다. [`app.ts`](../server/src/app.ts)

**CI는 무엇을 하나?**
코드를 올릴 때마다 GitHub Actions가 세 가지를 동시에 한다. 타입 검사와 테스트, 브라우저 테스트, Docker 이미지를 만들어 그 안에서 글자 인식까지 켜 보기다.

**백업은?**
매일 `pg_dump`로 뜨고 14일 동안 둔다. 되살릴 때는 쓰던 표를 다른 이름(schema)으로 옆에 두고 그 자리에 넣어서 덮지 않는다. 트랜잭션 하나로 하므로 도중에 끊겨도 반쯤 바뀐 상태가 없다. 잘못 되살렸으면 이름만 바꿔 바로 돌아간다. 비어 있는 데이터베이스는 백업하지 않는다. 되살린 뒤 숫자가 같은지 테스트가 확인한다.

### 더 커지면

**매장이 100곳이 되면 무엇을 바꾸나?**
1. 모든 표에 매장 번호를 넣고 로그인과 묶는다. 지금은 매장 하나만 된다.
2. 읽을 것을 작업 줄(queue)로 만든다. 글자 인식은 이미 따로 떼어서 대수만 늘리면 되지만, 지금은 앱 서버 한 대가 자기 메모리에 할 일을 적어 두어서, 서버가 두 대면 같은 invoice를 둘 다 읽을 수 있다. `for update skip locked`로 하나씩 가져가게 한다.
3. 늘 한 대만 켜지게 한 제한을 풀고, 데이터베이스를 유료로 바꾼다.
4. 직원별 계정과 권한을 만든다.

**마이크로서비스(microservices)로 안 나눈 까닭은?**
입고 한 번에 재고, 가격, 발주가 같이 바뀐다. 나누면 이걸 한 트랜잭션으로 못 묶는다. 저장할 것이 없고 CPU를 많이 쓰는 글자 인식만 나눴다. 나눌 까닭(따로 늘려야 한다)이 있는 것은 그것뿐이었다.

## 6. 어려운 질문

약한 곳을 먼저 알고 있으면 오히려 좋은 인상을 준다.

**AI가 코드를 다 쓴 것 아닌가?**
코드는 AI 코딩 도구(Claude Code)로 썼고, 커밋 기록에도 그렇게 나온다. 숨기지 않는다. 내가 한 일은 무엇을 만들지, 어디까지 믿을지 정한 것이다.

- 매장의 요구를 모아 첫 버전의 범위를 정했다. Clover 연동은 뒤로 미뤘다.
- invoice 한 번으로 재고와 가격을 같이 바꾸는 방식을 골랐다.
- 유료 AI를 쓰지 않고 무료 글자 인식으로 가기로 했다.
- invoice를 한 줄씩 실물과 비교하고, 애매한 것은 따로 빼기로 했다.
- 화면마다 시안을 보고 골랐고, 마음에 안 드는 디자인은 돌려보내 다시 만들게 했다.

설계서에서 **[결정]** 이라고 적힌 것이 내가 정한 것이다([설계서](superpowers/specs/2026-12-29-mart-inventory-app-design.md)).

> "I used an AI coding agent for the implementation. My job was the requirements, the trade-offs and deciding what had to be proven. I can walk you through any part of the code you pick."

마지막 문장은 7번을 다 한 뒤에만 말한다.

**이 많은 걸 이틀 만에 했나?**
그렇다. 커밋 기록도 이틀이다. AI 도구로 빨리 만들었고, 그래서 설계서, 계획, 테스트를 먼저 두어 빠른 만큼 틀리지 않게 했다. 매장에서 써 보는 일은 아직 남았다.

**96%는 처음 보는 자료로 잰 것인가?**
아니다. 조정에 쓴 자료다(training set에 가깝다). 9장은 처음에 따로 두었지만, 거기서 나온 문제를 고친 뒤에는 더는 처음 보는 자료가 아니다. 제대로 재려면 새 invoice가 필요하고, 매장에서 처음 넣는 몇 장이 그 시험이다.

**왜 아직 아무도 안 쓰나?**
첫 버전을 막 끝내고 서버에 올렸다. 진짜 휴대폰으로 보여 드리기, 첫 재고 세기가 남았다.

**지금 가장 큰 약점은?**
- 계산대에서 팔린 것이 재고에서 저절로 안 빠진다. Clover를 잇기 전에는 사람이 고친다.
- 매장 계정이 하나라 누가 고쳤는지 모른다.
- 로그인 잠금은 이메일 주소를 몰라도 서버에 닿는 사람이면 걸 수 있다. 아직 주소(IP)별 제한이 없다. 이미 로그인한 휴대폰은 계속 된다.
- 웹에서는 토큰을 브라우저 저장소(localStorage)에 둔다. 나쁜 스크립트가 끼어들면(XSS) 읽을 수 있는 자리다. 지금은 다른 회사의 스크립트를 하나도 부르지 않는다. 웹 앱을 오래 쓰게 되면 스크립트가 못 읽는 쿠키(HttpOnly)로 옮긴다.

알고도 미룬 것은 [decisions.md](decisions.md)에 모두 적어 두었다.

**다시 만든다면 무엇을 바꾸겠나?**
처음 보는 invoice를 더 많이 모아 몇 장은 끝까지 안 보고 남겨 두겠다. 메모리도 처음부터 쟀을 것이다. 글자 인식이 0.5GB쯤 쓴다고 짐작했다가, 재 보니 1.2~1.5GB라서 문서를 고쳤다. 시간도 늦게 쟀다. 어디가 느린지 처음부터 쟀으면 읽는 서버를 처음부터 나눴을 것이다.

## 7. 면접 전에 해 볼 것

읽기만 하면 꼬리 질문에서 막힌다. 직접 돌리고, 고쳐 보고, 소리 내어 말해 본다.

**읽을 파일** (이 순서로)

- [ ] [`001_base.sql`](../server/migrations/001_base.sql): 표를 종이에 그려 보기
- [ ] [`stock/change.ts`](../server/src/stock/change.ts): `for update`가 없으면 어떤 순서로 틀리는지 그려 보기
- [ ] [`once.ts`](../server/src/once.ts): 같은 요청이 동시에 두 개 오면 한 줄씩 따라가기
- [ ] [`orders/send.ts`](../server/src/orders/send.ts): 서버가 각 줄에서 꺼지면 어떤 상태로 남는지 말해 보기
- [ ] [`alike.ts`](../packages/core/src/alike.ts): 상품 두 개로 점수를 손으로 계산해 보기
- [ ] [`invoice-check.ts`](../packages/core/src/invoice-check.ts): 무엇을 왜 묻는지 말해 보기
- [ ] [`ocr/remote.ts`](../server/src/invoices/ocr/remote.ts)와 [`ocr/pool.ts`](../server/src/invoices/ocr/pool.ts): 글자 인식을 나눈 까닭 세 가지 말하기

**직접 해 볼 것**

- [ ] 앱을 켜고([run.md](run.md)) invoice 하나를 넣어 입고까지 끝내기
- [ ] 잠금을 지우면 재고가 진짜 틀리는지 보기. `stock/change.ts`와 `stock/routes.ts` 두 곳에서 `for update`를 지우고 아래를 돌린다. 23개여야 할 재고가 5개쯤으로 나오며 실패한다. 한 곳만 지우면 다른 잠금이 막아 줘서 통과한다. 본 뒤에 되돌린다

  ```bash
  npx vitest run --root server test/stock.test.ts
  ```

- [ ] 작은 기능 하나를 AI 없이 직접 고치고 테스트 쓰기. 면접에서 말할 수 있는 가장 확실한 내 코드가 된다
- [ ] 30초 소개와 이야기 두 개를 영어로 녹음해서 들어 보기

**다시 볼 개념:** transaction과 isolation level, row lock과 deadlock, idempotency, index, process와 thread, Node.js event loop, REST, 비밀번호 해시와 암호화의 차이, OCR의 detection과 recognition, precision과 recall

## 8. 다음에 채울 것

이력서에서 가장 힘 있는 것은 진짜 사용 결과다. 매장에서 쓰기 전과 쓴 뒤를 같은 방법으로 잰다.

| 무엇 | 쓰기 전 | 쓴 뒤 |
|---|---|---|
| invoice 한 장을 처리하는 시간 | | |
| 발주 한 번에 걸리는 시간 | | |
| 처음 보는 invoice에서 맞게 읽은 줄 | 해당 없음 | |
| 처리한 invoice 장수 | 해당 없음 | |
| 매장에서 쓴 기간과 휴대폰 수 | 해당 없음 | |

| 단계 | 끝나면 더할 이야기 |
|---|---|
| 올린 서버 재 보기 | 이야기 6의 숫자를 진짜로 바꾸기, 한 달 비용, 자다가 깰 때 처음 여는 시간 |
| 매장에서 써 보기 | 예상과 달랐던 것, 사장님 의견으로 바꾼 것 |
| 스토어 시험 배포 | TestFlight와 Google Play 내부 테스트 |
| Clover 연동 | 더하기가 없는 외부 API와 재고 맞추기, 호출 제한(rate limit) 다루기 |
