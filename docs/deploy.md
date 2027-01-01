# 인터넷에 서버 올리기

매장 컴퓨터를 켜 두지 않아도 어디서나 휴대폰으로 쓰게 하는 방법이다. 서버는 Google Cloud Run에, 데이터베이스는 Supabase에 둔다. 매장 하나가 쓰는 양이면 둘 다 무료 한도 안이다.

계정 두 개를 만들고, 명령 두 줄을 붙여 넣는다. 나머지는 스크립트가 한다. 처음에는 30분쯤 잡는다.

| 이름 | 하는 일 |
|---|---|
| **Supabase** | 상품, 재고, 발주가 들어 있는 데이터베이스(PostgreSQL) |
| **Cloud Run** | 우리 서버 프로그램이 도는 컴퓨터. 부를 때만 켜진다. 앱이 쓰는 서버(`hana`)와 invoice만 읽는 서버(`hana-reader`)가 있다 |
| **Cloud Storage** | invoice와 상품 사진, 매일 백업을 두는 곳 |
| **Cloud Shell** | 인터넷 창 안에서 명령을 치는 곳. 내 컴퓨터에 아무것도 설치하지 않는다 |

## 1. Supabase: 데이터베이스 만들기

1. [supabase.com](https://supabase.com/dashboard)에서 가입한다. 카드는 필요 없다.
2. **New project**를 누르고 채운다. 무료로는 프로젝트를 동시에 두 개까지 켤 수 있다.
   - 이름: `hana`
   - **Database password: Generate a password**를 누르고 **복사해서 비밀번호 관리 앱에 적어 둔다.** 만든 뒤에는 다시 보여 주지 않는다.
   - **Region: 매장에서 가까운 곳.** 처음에는 `Americas`로 되어 있다. 아래의 **Need a specific region?**을 누르고 고른다. 나중에 못 바꾼다.

     | 매장 | 고를 곳 |
     |---|---|
     | 동부, 남부 | East US (North Virginia), `us-east-1` |
     | 중부 | East US (Ohio), `us-east-2` |
     | 서부 | West US (Oregon), `us-west-2` |

   - **Enable Data API: 끈다.** 데이터베이스를 인터넷으로 바로 내주는 기능인데, 우리는 서버만 거치므로 쓰지 않는다. "Client libraries like supabase-js need the Data API"라는 노란 글이 나와도 괜찮다.
   - **Enable RLS on new tables automatically: 켠다.** 나중에 누가 실수로 Data API를 켜도 표가 안 보이게 하는 자물쇠다. 우리 서버는 표의 주인이라 막히지 않는다. 안 켜고 만들었어도 앱은 똑같이 되고, 다시 만들 필요는 없다.
   - 맨 위의 GitHub 연결과 맨 아래의 Advanced configuration은 건드리지 않는다.

3. **Create new project**를 누르고 1~2분 기다린다. Data API를 켠 채로 만들었으면 [여기](https://supabase.com/dashboard/project/_/integrations/data_api/overview)에서 끈다.
4. 화면 위의 **Connect**를 누른다. 오른쪽에 열린 창에서 **Direct**(Connection string) 칸을 누르고, 연결 방법을 **Session pooler**로 바꾼다([바로 가기](https://supabase.com/dashboard/project/_?showConnect=true&connectTab=direct&method=session)). 처음에 열리는 **Framework** 칸과 노란 **Enable Data API** 버튼은 누르지 않는다. `postgresql://`로 시작하고 가운데에 `pooler.supabase.com`이 들어 있는 주소가 나온다. 처음에 보이는 **Direct connection**은 Google에서 연결되지 않는다.
5. 이 창을 열어 둔 채로 다음으로 간다. 주소 안의 `[YOUR-PASSWORD]`는 고치지 않아도 된다. 비밀번호는 스크립트가 따로 묻는다.

**비밀번호는 채팅, 이메일, GitHub에 붙이지 않는다.** 3번의 스크립트에만 넣는다. 잊었으면 Supabase의 Database Settings에서 **Reset database password**로 새로 만든다. 서버를 올린 뒤에는 바꾸지 않는다. 서버가 옛 비밀번호로 연결하고 있다.

## 2. Google Cloud: 가입하기

1. [console.cloud.google.com](https://console.cloud.google.com)에 구글 계정으로 들어간다. 매장 계정이 있으면 그것으로 한다.
2. 무료 체험(**Start free**, **Try for free**)을 누르고 주소와 카드를 넣는다. 카드는 본인 확인용이고, 직접 **Activate**(정식 계정으로 바꾸기)를 누르기 전에는 돈이 나가지 않는다.
3. 화면 맨 위에 프로젝트 이름이 보이는지 본다. `My First Project`가 이미 있으면 그대로 쓴다. 없으면 이름을 눌러 **New project**로 만든다. 가입할 때 `이름-org`라는 조직이 저절로 생기는데, 그대로 두면 된다.
4. [결제](https://console.cloud.google.com/billing) 화면에 결제 계정이 하나 보이는지 본다. 없으면 가입이 덜 끝난 것이라 2번을 다시 한다.

> **90일 안에 할 일 하나.** 체험은 90일이다. 그 전에 콘솔의 **Activate**를 누르지 않으면 서버가 멈추고, 30일 더 지나면 지워진다. 누른 뒤에도 매달 무료 한도는 그대로 있다. 누르기 전에 아래의 [돈이 안 나가게 하는 장치](#돈이-안-나가게-하는-장치)가 있는지 본다. 달력에 가입한 날부터 80일 뒤를 적어 둔다.

## 3. 올리기

1. Google Cloud 화면 오른쪽 위의 **`>_`**(Activate Cloud Shell, Cloud Shell 활성화)를 누른다. 아래에 검은 창이 열린다. 허락을 물으면 **Authorize**를 누른다.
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
   | 데이터베이스 주소 | 1번에서 연 Supabase 창의 Session pooler 주소를 붙여 넣고 Enter. **화면에는 아무것도 안 보이는 게 맞다** |
   | 데이터베이스 비밀번호 | 프로젝트를 만들 때 적어 둔 것. 이것도 안 보인다 |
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

앱스토어 없이 홈 화면에 깐다. 돈이 안 들고, 바코드 스캔과 사진 촬영이 모두 된다. 주소는 스크립트가 마지막에 알려 준 `https://hana-`로 시작하는 것이다.

**아이폰** (Safari로 연다)

1. Safari에서 주소를 연다. 카카오톡 같은 앱 안에서 열지 않는다.
2. **공유**(네모에서 화살표가 올라가는 그림)를 누르고 **홈 화면에 추가**를 누른다. "웹 앱으로 열기"가 보이면 켜 둔다.
3. 홈 화면에 생긴 아이콘으로 열고 매장 이메일과 비밀번호로 로그인한다.

**안드로이드** (Chrome으로 연다)

1. Chrome에서 주소를 연다.
2. 오른쪽 위의 점 세 개를 누르고 **홈 화면에 추가**나 **앱 설치**를 누른다.
3. 홈 화면에 생긴 아이콘으로 열고 로그인한다.

처음 스캔할 때 카메라를 써도 되는지 물으면 **허용**을 누른다. 잘못 눌렀으면 이렇게 되돌린다.

- **아이폰:** 앱을 완전히 닫았다가 다시 열면 또 묻는다. 안 물으면 설정 → 앱 → Safari → 카메라를 "묻기"로 바꾼다.
- **안드로이드:** Chrome에서 주소를 열고, 주소 왼쪽의 그림 → 권한 → 카메라를 켠다.

알아 둘 것:

- 아이폰은 앱을 다시 열 때마다 카메라를 물을 수 있다. 스캔할 때 진동도 없다. 둘 다 아이폰이 정한 것이다.
- 한동안 안 쓰면 서버가 잔다. 그 뒤에 처음 열 때는 몇 초 걸린다.
- 앱을 고쳐서 올리면 다시 깔지 않아도 된다. 앱을 완전히 닫았다가 열면 새것이 나온다.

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

**되살리기.** 이름 없이 돌리면 있는 백업을 보여 준다. 백업을 지금 것의 자리에 넣고, 쓰던 것은 `before_20261230_154500` 같은 이름으로 데이터베이스 안에 남겨 둔다. 백업을 뜬 뒤에 바뀐 것은 되살린 것에 없다. 다시 로그인해야 할 수 있다. 도중에 창이 꺼지면 아무것도 바뀌지 않으니 다시 돌리면 된다.

```bash
cd ~/hana_inventory && bash deploy/google.sh restore
```

잘못 되살렸으면 화면에 나온 `before_`로 시작하는 이름을 백업 이름 자리에 적는다. 전으로 돌아간다.

```bash
cd ~/hana_inventory && bash deploy/google.sh restore before_20261230_154500
```

**서버 기록 보기.** 지역은 주소에 있는 것(`us-east4` 등)을 적는다.

```bash
gcloud run services logs read hana --region=us-east4 --limit=50
```

invoice가 안 읽히면 읽는 서버의 기록도 본다.

```bash
gcloud run services logs read hana-reader --region=us-east4 --limit=50
```

## 무료 한도와 우리가 쓰는 양

목표는 **한 푼도 안 내는 것**이다. 한도는 2027년 1월 1일에 확인했다.

| 무엇 | 매달 무료 | 우리가 쓰는 양 | 넘으면 |
|---|---|---|---|
| Cloud Run이 일하는 시간 | 앱 서버로 약 50시간 | 아래에 있다 | 41시간쯤에서 서버가 멈춘다 |
| Cloud Run이 휴대폰으로 보내는 양 | 1GB | 사진은 휴대폰마다 한 번만 받는다 | 1GB에 12센트쯤 |
| 사진과 백업 (Cloud Storage) | 5GB | invoice 한 장에 1MB가 안 된다 | 1GB에 한 달 2센트쯤 |
| 프로그램을 두는 곳 (Artifact Registry) | 0.5GB | 두 벌에 0.4GB. 더 오래된 것은 저절로 지운다 | 1GB에 한 달 10센트쯤 |
| 비밀 값 (Secret Manager) | 6개 | 2개. 옛 값은 스크립트가 지운다 | 하나에 한 달 6센트쯤 |
| 매일 백업을 부르는 시계 (Cloud Scheduler) | 3개 | 1개 | 하나에 한 달 10센트 |
| 프로그램 만들기 (Cloud Build) | 2,500분 | 한 번에 5~10분 | 거의 못 넘는다 |
| Supabase에 담는 양 | 500MB | 1년에 17MB쯤 는다 | 메일로 알려 주고, 그대로 두면 앱이 막힌다. 돈은 안 나간다 |
| Supabase가 보내는 양 | 5GB | 바뀐 것이 없으면 다시 안 보낸다 | 같다 |
| Supabase를 안 쓰는 날 | 7일 | 매일 백업이 쓴다 | **데이터베이스가 멈춘다.** 자료는 남아 있고, 1년 안에 **Resume project**를 누르면 다시 켜진다 |

**서버 시간은 invoice가 아니라 앱을 켜 두는 시간이 쓴다.** 앱이 화면에 떠 있는 동안 15초마다 바뀐 것이 있는지 묻는다. 한 번에 0.2초로 계산했다. 휴대폰을 넣어 두거나 화면이 꺼지면 묻지 않는다.

| 이렇게 쓰면 | 한 달에 |
|---|---|
| invoice 10장 읽기 | 10분쯤 (CPU 4개로 읽어서 기다리는 시간보다 많이 센다) |
| 휴대폰 2대를 하루 4시간씩 켜 두기 | 3시간쯤 |
| 휴대폰 3대를 하루 10시간씩 켜 두기 | 12시간쯤 |

- **앱 서버(`hana`)의 크기:** CPU 1개, 메모리 1GB, 많아야 한 대. 작을수록 무료 시간이 길다.
- **읽는 서버(`hana-reader`)의 크기:** CPU 4개, 메모리 2GB, 많아야 네 대. invoice를 넣을 때만 켜지고, 한 대가 한 장씩 읽어서 **네 장을 한꺼번에** 읽는다. 무료는 CPU가 일한 시간으로 세므로, 네 대가 1분 일하는 것과 한 대가 4분 일하는 것이 같다. 새로 만든 Google 계정이 컴퓨터를 적게만 빌려주면 스크립트가 두 대나 한 대로 줄여서 올린다.
- **읽는 시간:** 내 컴퓨터에서 한 장에 4~7초, 10장을 읽는 서버 한 대로 59초 걸렸다([시험 결과](read-test.md)). 진짜 Google에서는 아직 재지 않았다. 읽는 동안에도 앱은 그대로 쓴다.
- **안 쓸 때:** 아무도 안 쓰면 둘 다 꺼진다. 오래 안 쓰다가 열면 처음 한 번은 몇 초 걸린다.
- **담는 양:** 나중에 Clover에서 하루 1,000줄씩 받으면 1년에 85MB쯤이다. 500MB면 몇 년은 쓴다.

## 돈이 안 나가게 하는 장치

스크립트가 두 개를 만든다. [Budgets & alerts](https://console.cloud.google.com/billing/budgets)에서 볼 수 있다.

| 이름 | 하는 일 |
|---|---|
| `hana-stop` | Cloud Run이 무료를 다 쓰기 전에 Google이 서버를 **멈춘다**(spend cap) |
| `hana` | 무료를 빼고 1센트라도 나가면 **이메일을 보낸다** |

- **멈추면 어떻게 되나:** 앱이 안 열린다. 상품, 재고, 사진은 그대로 있다. 다음 달 1일에 저절로 다시 켜진다. 바로 켜려면 위 화면에서 `hana-stop`을 열고 손으로 푼다. 그때부터는 돈이 나갈 수 있다.
- **4달러라고 나오는데 왜 0원인가:** Google은 이 장치에서 무료로 쓴 것까지 정가로 센다. 우리 서버들이 한 달 무료 한도를 다 쓰면 정가로 4.5달러가 넘는다. 그 전인 4달러에서 멈춘다. 3달러, 4달러 이메일이 와도 낸 돈은 0원이다.
- **못 막는 것:** 누가 일부러 서버를 공격하면 멈추기 전에 몇 달러까지 나갈 수 있다. 세는 데 시간이 조금 걸리고, 요청 수와 보내는 양은 시간과 따로 세기 때문이다. Cloud Run 말고 다른 것(사진, 프로그램을 두는 곳)은 멈추지 않고 이메일만 온다. 넘어도 센트 단위다.
- **약속은 아니다:** Google은 무료 한도에 끝나는 날이 없지만 바뀔 수는 있다고 적어 두었다. 바뀌면 매장 컴퓨터로 옮긴다([켜고 쓰는 방법](run.md)). 같은 프로그램이 그대로 돈다.

**스크립트가 못 만들었다고 하면** 같은 명령을 한 번 더 돌린다. 그래도 안 되면 위 화면에서 직접 만든다.

1. **Create budget**을 누르고 이름을 `hana-stop`으로 적는다.
2. 프로젝트 하나와 **Cloud Run** 하나만 고르고, 기간은 한 달로 둔다.
3. 금액은 4달러. 할 일은 알림이 아니라 **멈추기(cap spend)**로 고른다.
4. 하나 더 만든다. 이름은 `hana`, 금액은 1달러, 알림만 하고 기준은 1%와 100%로 적는다.

**이 장치가 화면에 보이기 전에는 Activate를 누르지 않는다.** 체험 중에는 이 장치가 없어도 돈이 안 나간다.

## 다 그만두고 싶을 때

Google Cloud의 [Manage resources](https://console.cloud.google.com/cloud-resource-manager)에서 프로젝트를 지우고, Supabase에서도 프로젝트를 지운다. 사진, 백업, 재고가 모두 사라지므로 필요한 백업은 먼저 내려받는다.
