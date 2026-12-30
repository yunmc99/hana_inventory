# 인터넷에 서버 올리기

매장 컴퓨터를 켜 두지 않아도 어디서나 휴대폰으로 쓰게 하는 방법이다. 서버는 Google Cloud Run에, 데이터베이스는 Neon에 둔다. 매장 하나가 쓰는 양이면 둘 다 무료 한도 안이다.

계정 두 개를 만들고, 명령 두 줄을 붙여 넣는다. 나머지는 스크립트가 한다. 처음에는 30분쯤 잡는다.

| 이름 | 하는 일 |
|---|---|
| **Neon** | 상품, 재고, 발주가 들어 있는 데이터베이스(PostgreSQL) |
| **Cloud Run** | 우리 서버 프로그램이 도는 컴퓨터. 부를 때만 켜진다 |
| **Cloud Storage** | invoice와 상품 사진, 매일 백업을 두는 곳 |
| **Cloud Shell** | 인터넷 창 안에서 명령을 치는 곳. 내 컴퓨터에 아무것도 설치하지 않는다 |

## 1. Neon: 데이터베이스 만들기

1. [neon.com](https://neon.com)에서 **Sign up**을 누르고 구글 계정으로 가입한다. 카드는 필요 없다.
2. 새 프로젝트(**New Project**)를 만든다.
   - 이름: `hana`
   - **Postgres 버전: 16.** 처음에는 더 높은 숫자로 되어 있다. 버전이 안 보이면 Postgres 칸을 펼친다. 나중에 못 바꾼다.
   - **지역(Region): 매장에서 가까운 AWS 지역.** 나중에 못 바꾼다.

     | 매장 | 고를 곳 |
     |---|---|
     | 동부, 남부 | AWS US East 1 (N. Virginia) |
     | 중부 | AWS US East 2 (Ohio) |
     | 서부 | AWS US West 2 (Oregon) |

3. 만든 프로젝트에서 **Connect**를 누른다. `postgresql://`로 시작하는 긴 주소가 나온다. **Connection pooling**은 끈다. 안 꺼도 스크립트가 고친다.
4. 이 창을 열어 둔 채로 다음으로 간다.

**이 주소 안에는 비밀번호가 들어 있다.** 채팅, 이메일, GitHub에 붙이지 않는다. 3번의 스크립트에만 붙여 넣는다.

## 2. Google Cloud: 가입하기

1. [console.cloud.google.com](https://console.cloud.google.com)에 구글 계정으로 들어간다. 매장 계정이 있으면 그것으로 한다.
2. 무료 체험(**Start free**, **Try for free**)을 누르고 주소와 카드를 넣는다. 카드는 본인 확인용이고, 직접 **Activate**(정식 계정으로 바꾸기)를 누르기 전에는 돈이 나가지 않는다.
3. 화면 맨 위에 프로젝트 이름이 보이는지 본다. `My First Project`가 이미 있으면 그대로 쓴다. 없으면 이름을 눌러 **New project**로 만든다.

> **90일 안에 할 일 하나.** 체험은 90일이다. 그 전에 콘솔의 **Activate**를 누르지 않으면 서버가 멈추고, 30일 더 지나면 지워진다. 누른 뒤에도 매달 무료 한도는 그대로 있고, 넘은 만큼만 돈이 나간다. 달력에 가입한 날부터 80일 뒤를 적어 둔다.

## 3. 올리기

1. Google Cloud 화면 오른쪽 위의 **`>_`**(Activate Cloud Shell)를 누른다. 아래에 검은 창이 열린다. 허락을 물으면 **Authorize**를 누른다.
2. 코드를 받는다.

   ```bash
   git clone https://github.com/yunmc99/hana_inventory.git
   ```

3. 스크립트를 돌린다.

   ```bash
   cd ~/hana_inventory && bash deploy/google.sh
   ```

4. 묻는 것에 답한다.

   | 묻는 것 | 답 |
   |---|---|
   | 데이터베이스 주소 | 1번에서 연 Neon 창의 주소를 붙여 넣고 Enter. **화면에는 아무것도 안 보이는 게 맞다** |
   | 매장 시간대 | 동부 `1`, 중부 `2`, 산악 `3`, 서부 `4` |
   | 매장 이름, 이메일, 비밀번호 | 앱에 로그인할 때 쓸 것. 비밀번호는 8자 이상이고 다른 곳에서 안 쓰는 것으로 |

   중간의 "프로그램 만들기"는 5~10분 걸린다. 창을 닫지 않는다.

5. 끝나면 `https://hana-숫자.지역.run.app` 주소가 나온다. 휴대폰에서 열고 로그인한다.

**중간에 멈추면** 마지막 줄의 이유를 보고 고친 다음, 같은 명령을 다시 돌린다. 이미 된 것은 건너뛴다.

## 4. 거래처 품목표 넣기

1. Cloud Shell 창 오른쪽 위의 점 세 개를 누르고 **Upload**로 품목 엑셀 파일을 올린다.
2. 파일 이름을 맞춰 돌린다. 이름에 빈칸이 있으면 따옴표가 있어야 한다.

   ```bash
   cd ~/hana_inventory && bash deploy/google.sh import ~/"items.xlsx"
   ```

3. 먼저 저장하지 않고 몇 줄인지 보여 준다. 맞으면 `y`를 누른다. 이미 넣은 줄은 다시 들어가지 않는다.
4. 앱의 설정에서 "같은 상품 묶기"와 "첫 재고 확인"을 한다.

## 5. 휴대폰에서 쓰기

- **브라우저:** 주소를 열고 "홈 화면에 추가"를 하면 앱처럼 아이콘이 생긴다. 카메라로 바코드를 스캔하는 것만 안 되고, 번호를 적어서 찾는다.
- **바코드 스캔까지:** 스토어에 올리기 전에는 Expo Go로 연다. 컴퓨터에서 [켜고 쓰는 방법의 4번](run.md#4-휴대폰에서-열기)대로 준비하고, 주소만 바꿔 켠다.

  ```bash
  EXPO_PUBLIC_API_URL=https://hana-숫자.지역.run.app npm start -w app
  ```

## 6. 발주 이메일 켜기 (나중에 해도 된다)

보내는 Gmail에 2단계 인증을 켜고 [앱 비밀번호](https://myaccount.google.com/apppasswords)를 만든다. 그다음 Cloud Shell에서 돌린다.

```bash
cd ~/hana_inventory && bash deploy/google.sh mail
```

거래처 하나의 이메일을 내 주소로 적고 발주를 한 통 보내서 잘 오는지 본다.

## 그 뒤에 쓰는 명령

모두 Cloud Shell에서 돌린다.

**새 코드 올리기.** 아무것도 묻지 않는다.

```bash
cd ~/hana_inventory && git pull && bash deploy/google.sh
```

**로그인 이메일이나 비밀번호 바꾸기.** 모든 휴대폰이 로그아웃된다.

```bash
cd ~/hana_inventory && bash deploy/google.sh account
```

**지금 백업하기.** 매일 새벽 3시 40분에는 저절로 되고, 14일 동안 둔다. 품목표를 넣은 날 이 명령으로 한 번 확인한다. 상품이 하나도 없으면 백업하지 않는다. 사진은 데이터베이스 밖에 있어서 백업 파일에 안 들어가고, Cloud Storage에 그대로 남는다.

```bash
cd ~/hana_inventory && bash deploy/google.sh backup
```

**되살리기.** 이름 없이 돌리면 있는 백업을 보여 준다. 새 데이터베이스에 넣고 서버가 그것을 쓰게 한다. 쓰던 데이터베이스는 Neon에 그대로 남는다. 백업을 뜬 뒤에 바뀐 것은 새 데이터베이스에 없다.

```bash
cd ~/hana_inventory && bash deploy/google.sh restore
```

**서버 기록 보기.** 지역은 주소에 있는 것(`us-east4` 등)을 적는다.

```bash
gcloud run services logs read hana --region=us-east4 --limit=50
```

## 무료 한도와 넘으면 생기는 일

한도는 2026년 12월에 확인했다.

| 무엇 | 매달 무료 | 넘으면 |
|---|---|---|
| Neon이 켜져 있는 시간 | 약 400시간 (하루 13시간쯤) | **다음 달까지 데이터베이스가 멈춘다.** 돈은 안 나간다 |
| Neon이 보내는 양 | 5GB | 같다 |
| Neon에 담는 양 | 1GB | 더 저장하지 못한다 |
| Cloud Run이 일하는 시간 | 약 25시간 | 조금씩 돈이 나간다 |
| 사진과 백업 | 5GB | 1GB에 한 달 2센트쯤 |
| Google에서 휴대폰으로 보내는 양 | 1GB | 1GB에 12센트쯤 |

- 앱이 화면에 떠 있으면 15초마다 서버에 묻고, 그동안 Neon도 켜져 있다. **안 쓸 때는 화면을 끈다.** 태블릿에 하루 종일 띄워 두면 400시간을 넘는다.
- 바뀐 것이 없으면 목록을 다시 보내지 않고, 사진은 데이터베이스 밖에 둔다. 둘 다 Neon의 5GB를 아끼려고 그렇게 만들었다.
- Neon은 5분 동안 아무도 안 쓰면 잠들고, 서버도 꺼진다. 오래 안 쓰다가 열면 처음 한 번은 몇 초 걸린다.

**요금 알림.** 스크립트가 "한 달 1달러의 50%와 100%" 알림을 만든다. Google은 금액에서 저절로 멈추지 않고 이메일만 보낸다. 못 만들었다고 나오면 [Budgets & alerts](https://console.cloud.google.com/billing/budgets)에서 **Create budget**으로 직접 만든다. 서버는 많아야 한 대만 켜지게 해서 갑자기 큰돈이 나오지 않게 했다.

## 다 그만두고 싶을 때

Google Cloud의 [Manage resources](https://console.cloud.google.com/cloud-resource-manager)에서 프로젝트를 지우고, Neon에서도 프로젝트를 지운다. 사진, 백업, 재고가 모두 사라지므로 필요한 백업은 먼저 내려받는다.
