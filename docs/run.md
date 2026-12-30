# 켜고 쓰는 방법

서버, 웹 화면, 데이터베이스, 매일 백업이 [Docker](https://docs.docker.com/get-started/get-docker/) 하나로 같이 켜진다. 휴대폰 앱은 정식으로 설치하기 전까지 Expo Go로 연다.

## 1. 컴퓨터에서 켜기

Docker Desktop을 설치하고 켠 다음, 이 폴더에서 설정 파일을 만든다.

```bash
cp .env.example .env
```

`.env`에서 두 가지를 고친다.

- `PUBLIC_URL`: 휴대폰이 이 컴퓨터를 찾는 주소. 컴퓨터의 와이파이 주소가 `192.168.0.10`이면 `http://192.168.0.10:8080`이다.
- `TZ`: 매장 시간대. 예: `America/New_York`. 며칠 전에 발주했는지를 이 시간으로 센다. 비어 있으면 켜지지 않는다.

그리고 켠다. 처음에는 몇 분 걸린다.

```bash
docker compose up -d --build
```

브라우저에서 `http://localhost:8080`을 열면 로그인 화면이 나온다. 코드를 새로 받은 뒤에도 같은 명령으로 다시 켠다.

## 2. 매장 계정 만들기

매장 이름, 이메일, 비밀번호를 차례로 묻는다.

```bash
docker compose exec server npm run account
```

같은 명령을 다시 쓰면 지금 로그인 이메일을 보여 주고, 이메일과 비밀번호를 새로 정한다. 이때 모든 휴대폰이 로그아웃된다. 휴대폰을 잃어버렸거나 이메일을 잘못 적어서 못 들어갈 때 쓴다.

비밀번호를 이메일로 다시 만들려면 `.env`에 `SMTP_URL`과 `MAIL_FROM`이 있어야 한다. 없으면 위의 명령으로 바꾼다.

## 3. 거래처 품목표 넣기

엑셀 파일을 `private/`에 넣는다. 이 폴더는 GitHub에 올라가지 않는다. 먼저 저장하지 않고 시험 삼아 돌린다.

```bash
docker compose run --rm -v ./private:/private:ro server npm run import -- /private/items.xlsx --dry
```

결과가 맞으면 `--dry`를 빼고 한 번 더 돌린다. 이미 넣은 줄은 다시 들어가지 않는다.

그다음 앱의 설정에서 "같은 상품 묶기"와 "첫 재고 확인"을 한다.

## 4. 휴대폰에서 열기

컴퓨터와 휴대폰이 같은 와이파이에 있어야 한다.

1. 휴대폰에 Expo Go를 설치한다(App Store, Google Play).
2. 컴퓨터에 [Node.js](https://nodejs.org/) 22 이상을 설치하고, 이 폴더에서 한 번만 돌린다.

   ```bash
   npm ci
   ```

3. 앱을 켠다.

   ```bash
   npm start -w app
   ```

4. 화면에 나온 QR 코드를 찍는다. 아이폰은 카메라 앱으로, 안드로이드는 Expo Go 안에서 찍는다.

앱은 QR 코드를 만든 컴퓨터의 8080번에서 서버를 찾는다. 서버가 다른 곳에 있으면 주소를 알려 준다.

```bash
EXPO_PUBLIC_API_URL=https://hana.example npm start -w app
```

휴대폰 브라우저에서 `http://192.168.0.10:8080`처럼 열어도 되지만, 브라우저는 `https`가 아니면 카메라를 막는다. 스캔은 Expo Go에서 한다.

연결이 안 되면 컴퓨터의 방화벽이 8080번(서버)과 8081번(앱)을 막고 있는지 본다.

## 5. 백업과 되살리기

켜져 있는 동안 하루 한 번 `backups/`에 `hana-2026-12-30-0900.dump`처럼 날짜와 시각 이름으로 저장하고, 14일이 지난 것은 지운다. 같은 날 여러 번 하면 처음 것과 마지막 것만 남긴다. 백업을 못 한 날에는 오래된 것도 지우지 않고, 상품이 하나도 없는 데이터베이스는 백업하지 않는다.

**`backups/`는 같은 컴퓨터 안에 있다.** 컴퓨터가 고장 나면 같이 사라지므로, 일주일에 한 번은 다른 곳(USB, 매장의 Google Drive)에 복사한다. 거래처와 단가가 들어 있으니 아무에게나 보내지 않는다.

지금 바로 백업하기:

```bash
docker compose exec backup npm run backup
```

백업이 잘 되고 있는지 보기:

```bash
docker compose logs --tail 20 backup
```

되살리기는 새 데이터베이스를 만들어 거기에 넣는다. 쓰던 데이터베이스는 그대로 남는다.

```bash
docker compose run --rm backup npm run restore -- /backups/hana-2026-12-30-0900.dump hana_2
```

`.env`의 `DB_NAME`을 `hana_2`로 바꾸고 다시 켠다.

```bash
docker compose up -d
```

전으로 돌아가려면 `DB_NAME`을 원래 이름으로 바꾸고 다시 켠다.

컴퓨터가 고장 나서 새 컴퓨터로 옮길 때:

1. 새 컴퓨터에서 1번(컴퓨터에서 켜기)대로 켠다. 매장 계정은 만들지 않는다.
2. USB에 복사해 둔 `.dump` 파일 중 가장 최근 것을 새 컴퓨터의 `backups/`에 넣는다.
3. 위의 되살리기 명령을 그 파일 이름으로 쓰고, `DB_NAME`을 바꿔서 다시 켠다. 이메일과 비밀번호는 전과 같다.
4. 컴퓨터의 주소가 달라졌으면 휴대폰에서 여는 주소도 새 주소로 바꾼다.

## 6. 코드를 고칠 때

데이터베이스만 Docker로 켜고 서버는 바로 돌린다.

```bash
docker compose up -d db
```

```bash
npm run web -w app && npm run dev -w server
```

시험은 세 가지다.

```bash
npm run typecheck && npm test && npm run e2e
```

`npm test`에는 백업 시험도 있어서 `pg_dump`와 `pg_restore` 16이 컴퓨터에 있어야 한다. 더 새 버전으로는 16 데이터베이스에 되살리지 못한다. Docker로 켠 것은 버전이 맞춰져 있다. `npm run e2e`를 처음 돌리기 전에는 시험용 브라우저를 받는다.

```bash
npx playwright install chromium
```

## 휴대폰 확인

진짜 휴대폰에서 사람이 확인하고 적는다. 같은 물건 5개를 두 휴대폰으로 스캔한다.

| 확인할 것 | 아이폰 | 안드로이드 |
|---|---|---|
| 5개 모두 같은 상품이 뜬다 | | |
| 한쪽에서 고친 개수가 15초 안에 다른 쪽에 보인다 | | |
| 바코드를 비추고 상품이 뜰 때까지 답답하지 않다 | | |
| 개수를 적을 때 저장 버튼이 자판 위에 보인다 | | |
| 매장과 발주 이메일에서 끝인사를 적을 때 글이 자판에 가리지 않는다 | | |
| 안드로이드 뒤로 버튼: 첫 재고 확인에서 연 카메라만 닫힌다 | 없음 | |
| 와이파이를 끄면 저장이 꺼지고, 켜면 다시 된다 | | |
