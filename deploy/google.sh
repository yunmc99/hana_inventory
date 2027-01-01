#!/usr/bin/env bash
# Puts the server on Google Cloud Run, with a Supabase database. Run it in Google Cloud Shell. docs/deploy.md tells how.
#
#   bash deploy/google.sh               sets everything up, and later puts up the newest code
#   bash deploy/google.sh account       makes the shop's account, or changes its email and password
#   bash deploy/google.sh import FILE   puts in the suppliers' item list, after showing what it would do
#   bash deploy/google.sh mail          sets up sending orders by email
#   bash deploy/google.sh backup        makes a backup now
#   bash deploy/google.sh restore NAME  puts that backup in the place of what is there, or takes back what was there before
#
# Each step looks at what is there already, so after a failure it can simply run again.
set -euo pipefail
cd "$(dirname "$0")/.."

say() { printf '\n\033[1m%s\033[0m\n' "$*"; }
stop() { printf '\n%s\n' "$*" >&2; exit 1; }
quiet() { "$@" >/dev/null 2>&1; }
# Something that was just made is not known everywhere at Google for some seconds.
again() {
  for _ in 1 2 3 4 5; do quiet "$@" && return; sleep "${WAIT:-5}"; done
  "$@" >/dev/null
}

# Supabase signs its own certificates.
export PGSSLMODE=verify-full PGSSLROOTCERT=$PWD/server/certs/supabase-root-2021.crt
command -v psql >/dev/null || psql() { docker run --rm -e PGSSLMODE -e PGSSLROOTCERT=/root.crt -v "$PGSSLROOTCERT:/root.crt:ro" postgres:17-alpine psql "$@"; }

PROJECT=$(gcloud config get-value project 2>/dev/null) || true
# A new Cloud Shell window often does not know it. Most shops have only one.
if [[ -z $PROJECT || $PROJECT == '(unset)' ]]; then
  PROJECT=$(gcloud projects list --format='value(projectId)') || true
  [[ -n $PROJECT && $PROJECT != *$'\n'* ]] || stop "프로젝트를 먼저 골라야 합니다. 아래에서 쓸 것의 이름을 넣어 돌리세요: gcloud config set project 프로젝트ID"$'\n'"$PROJECT"
fi
export CLOUDSDK_CORE_PROJECT=$PROJECT

DB_SECRET=hana-database-url
SMTP_SECRET=hana-smtp-url
SERVER=hana-server@$PROJECT.iam.gserviceaccount.com
READER=hana-reader@$PROJECT.iam.gserviceaccount.com
KEEPER=hana-backup@$PROJECT.iam.gserviceaccount.com
FILES=$PROJECT-hana-files
BACKUPS=$PROJECT-hana-backups

secret() { gcloud secrets versions access latest --secret="$1" 2>/dev/null; }
# The value goes in through a pipe, where a list of running programs does not show it.
keep_secret() {
  quiet gcloud secrets describe "$1" || gcloud secrets create "$1" --replication-policy=automatic --quiet >/dev/null
  printf %s "$2" | gcloud secrets versions add "$1" --data-file=- --quiet >/dev/null
  # Six values are free, and old ones count until they are destroyed.
  local old
  for old in $(gcloud secrets versions list "$1" --filter='state!=DESTROYED' --sort-by=~createTime --format='value(name.basename())' 2>/dev/null | tail -n +2); do
    quiet gcloud secrets versions destroy "$old" --secret="$1" --quiet || true
  done
}

# A password may hold signs that mean something else inside an address.
in_address() {
  local LC_ALL=C i c
  for ((i = 0; i < ${#1}; i++)); do
    c=${1:i:1}
    case $c in [a-zA-Z0-9._~-]) printf %s "$c" ;; *) printf '%%%02X' $(($(printf %d "'$c") & 255)) ;; esac
  done
}

ask_database() {
  echo 'Supabase의 Connect 창에서 Session pooler 주소를 복사해 그대로 붙여 넣고 Enter를 누르세요. 화면에는 안 보입니다.'
  local typed password
  read -rsp '데이터베이스 주소: ' typed
  echo
  [[ $typed =~ postgres(ql)?://[^[:space:]\'\"]+ ]] || stop '주소가 아닙니다. postgresql:// 로 시작하는 것을 복사하세요.'
  DATABASE_URL=${BASH_REMATCH[0]}
  [[ $DATABASE_URL == *.pooler.supabase.com:* ]] || stop 'Google에서는 이 주소로 연결이 안 됩니다. Supabase의 Connect 창에서 Session pooler를 고르고 그 주소를 복사하세요.'
  # Behind the other port each transaction may get another connection. A backup needs one that stays.
  DATABASE_URL=${DATABASE_URL%%\?*}
  DATABASE_URL=${DATABASE_URL/.com:6543/.com:5432}
  if [[ $DATABASE_URL =~ ^([^:]+://[^:]+:)\[[^]]*\](@.*)$ ]]; then
    local before=${BASH_REMATCH[1]} after=${BASH_REMATCH[2]}
    read -rsp '데이터베이스 비밀번호: ' password
    echo
    DATABASE_URL=$before$(in_address "$password")$after
  fi
  local version
  version=$(psql "$DATABASE_URL" -Atc 'show server_version_num') || stop '데이터베이스에 연결하지 못했습니다. 주소를 다시 복사하고, 프로젝트를 만들 때 정한 비밀번호를 적으세요.'
  [[ $version == 17* ]] || stop "Postgres ${version:0:2}입니다. 백업이 되려면 17이어야 합니다. Supabase에서 프로젝트를 새로 만드세요."
  export DATABASE_URL
}

# Next to the database, because every answer asks it several things. The photos stay where Google keeps 5 GB for free.
places() {
  case $DATABASE_URL in
    *us-east-1.pooler.*) REGION=us-east4 STORAGE=us-east1 ;;
    *us-east-2.pooler.*) REGION=us-east5 STORAGE=us-east1 ;;
    *us-west-[12].pooler.*) REGION=us-west1 STORAGE=us-west1 ;;
    *) REGION=us-central1 STORAGE=us-central1 ;;
  esac
  NUMBER=$(gcloud projects describe "$PROJECT" --format='value(projectNumber)')
  ADDRESS=https://hana-$NUMBER.$REGION.run.app
  IMAGES=$REGION-docker.pkg.dev/$PROJECT/hana
}

known_database() {
  DATABASE_URL=$(secret $DB_SECRET) || stop '먼저 올려야 합니다: bash deploy/google.sh'
  export DATABASE_URL
  places
}

ask_time_zone() {
  echo '매장 시간대를 고르세요. 며칠 전에 발주했는지를 이 시간으로 셉니다.'
  echo '  1 동부(뉴욕, 애틀랜타)  2 중부(시카고, 달라스)  3 산악(덴버)  4 서부(LA, 시애틀)'
  local n
  read -rp '번호, 또는 America/Phoenix 같은 이름: ' n
  case $n in
    1) ZONE=America/New_York ;; 2) ZONE=America/Chicago ;; 3) ZONE=America/Denver ;; 4) ZONE=America/Los_Angeles ;; *) ZONE=$n ;;
  esac
  [[ $ZONE =~ ^[A-Z][A-Za-z_]+/[A-Za-z_/]+$ && (! -d /usr/share/zoneinfo || -f /usr/share/zoneinfo/$ZONE) ]] || stop "$ZONE 은(는) 없는 시간대입니다."
}

# Runs one of the server's own tools here, against the shop's database.
tool() {
  local image
  image=$(gcloud run services describe hana --region="$REGION" --format='value(spec.template.spec.containers[0].image)' 2>/dev/null) || stop '먼저 올려야 합니다: bash deploy/google.sh'
  gcloud auth configure-docker "$REGION-docker.pkg.dev" --quiet 2>/dev/null
  docker run --rm -it -e DATABASE_URL -v "$PWD/private:/private:ro" "$image" "$@"
}

account() { [[ -t 0 ]] || stop '매장 계정은 화면에서 물어봅니다.'; mkdir -p private; tool npm run account; }

role() { # role SECRET|BUCKET|SERVICE|JOB|PROJECT name who role
  local who=serviceAccount:$3
  case $1 in
    secret) again gcloud secrets add-iam-policy-binding "$2" --member="$who" --role="$4" --quiet ;;
    bucket) again gcloud storage buckets add-iam-policy-binding "gs://$2" --member="$who" --role="$4" --quiet ;;
    service) again gcloud run services add-iam-policy-binding "$2" --region="$REGION" --member="$who" --role="$4" --quiet ;;
    job) again gcloud run jobs add-iam-policy-binding "$2" --region="$REGION" --member="$who" --role="$4" --quiet ;;
    project) again gcloud projects add-iam-policy-binding "$2" --member="$who" --role="$4" --condition=None --quiet ;;
  esac
}

allow() {
  for name in hana-server hana-reader hana-backup; do
    quiet gcloud iam service-accounts describe "$name@$PROJECT.iam.gserviceaccount.com" || gcloud iam service-accounts create "$name" --quiet
  done
  for bucket in "$FILES" "$BACKUPS"; do
    quiet gcloud storage buckets describe "gs://$bucket" ||
      gcloud storage buckets create "gs://$bucket" --location=$STORAGE --uniform-bucket-level-access --public-access-prevention --quiet
  done
  # The server cannot touch the backups.
  role secret $DB_SECRET "$SERVER" roles/secretmanager.secretAccessor
  role secret $DB_SECRET "$KEEPER" roles/secretmanager.secretAccessor
  role bucket "$FILES" "$SERVER" roles/storage.objectUser
  role bucket "$BACKUPS" "$KEEPER" roles/storage.objectUser
  # Builds run as this account. Newer projects do not give it this by themselves.
  role project "$PROJECT" "$NUMBER-compute@developer.gserviceaccount.com" roles/cloudbuild.builds.builder
}

build() {
  IMAGE=$IMAGES/server:$(git rev-parse --short=12 HEAD)
  quiet gcloud artifacts repositories describe hana --location="$REGION" ||
    gcloud artifacts repositories create hana --repository-format=docker --location="$REGION" --quiet
  # Two versions fit into the free half gigabyte.
  gcloud artifacts repositories set-cleanup-policies hana --location="$REGION" --policy=deploy/keep-two.json --no-dry-run --quiet >/dev/null
  # The place Google would choose for the code by itself is not one of the free ones.
  quiet gcloud artifacts docker images describe "$IMAGE" || gcloud builds submit --tag="$IMAGE" --gcs-source-staging-dir="gs://$BACKUPS/source" --timeout=30m --quiet
}

# The container's own user (1000) has to be allowed to write there.
folder() { echo "name=$1,type=cloud-storage,bucket=$2,mount-options=uid=1000;gid=1000"; }

# Reads invoice pages, several at the same time, and is there only while it does. Only our server may call it, and it can reach nothing of the shop.
reader() {
  # Google lets a new customer have only so many processors at once.
  for READERS in 4 2 1; do
    gcloud run deploy hana-reader --image="$IMAGE" --region="$REGION" --service-account="$READER" --no-allow-unauthenticated \
      --command=node --args=--import,tsx,src/reading-service.ts --cpu=4 --memory=2Gi --min-instances=0 --max-instances=$READERS --concurrency=1 \
      --timeout=300 --cpu-throttling --cpu-boost --execution-environment=gen2 --quiet && break
    [[ $READERS != 1 ]] || stop 'invoice를 읽는 서버를 못 올렸습니다. 까닭은 바로 위에 영어로 나와 있습니다.'
  done
  role service hana-reader "$SERVER" roles/run.invoker
  # Our server has to call it by exactly this name to be let in.
  READER_ADDRESS=$(gcloud run services describe hana-reader --region="$REGION" --format='value(status.url)')
}

server() {
  local settings="PUBLIC_URL=$ADDRESS,FILES_DIR=/files,READER_URL=$READER_ADDRESS,READERS=$READERS"
  [[ -n $ZONE ]] && settings+=",TZ=$ZONE"
  # Phones call it, and it checks who they are by itself. Giving everybody a role instead is forbidden in some organizations, and Google makes one for every new customer.
  # One server at most, and a small one, so that the free hours last long. stop_at_free() counts with the size of both servers.
  gcloud run deploy hana --image="$IMAGE" --region="$REGION" --service-account="$SERVER" --no-invoker-iam-check \
    --cpu=1 --memory=1Gi --min-instances=0 --max-instances=1 --concurrency=80 --timeout=300 --cpu-throttling --cpu-boost \
    --execution-environment=gen2 --add-volume="$(folder files "$FILES")" --add-volume-mount=volume=files,mount-path=/files \
    --update-env-vars="$settings" --update-secrets=DATABASE_URL=$DB_SECRET:latest --quiet
}

backups() {
  local settings=BACKUP_DIR=/backups
  [[ -n $ZONE ]] && settings+=",TZ=$ZONE"
  gcloud run jobs deploy hana-backup --image="$IMAGE" --region="$REGION" --service-account="$KEEPER" --command=npm --args=run,backup \
    --cpu=1 --memory=1Gi --max-retries=1 --task-timeout=15m \
    --add-volume="$(folder backups "$BACKUPS")" --add-volume-mount=volume=backups,mount-path=/backups \
    --update-env-vars="$settings" --update-secrets=DATABASE_URL=$DB_SECRET:latest --quiet
  role job hana-backup "$KEEPER" roles/run.invoker
  quiet gcloud scheduler jobs describe hana-backup --location=us-central1 ||
    again gcloud scheduler jobs create http hana-backup --location=us-central1 --schedule='40 3 * * *' --time-zone="$ZONE" --http-method=POST \
      --uri="https://run.googleapis.com/v2/projects/$PROJECT/locations/$REGION/jobs/hana-backup:run" --oauth-service-account-email="$KEEPER" --quiet
}

# The shop must never have to pay. Google stops the server before the free part of a month is used up, and sends an email when anything costs a cent.
budgets() {
  local bill
  bill=$(gcloud billing projects describe "$PROJECT" --format='value(billingAccountName)' 2>/dev/null) || true
  bill=${bill#billingAccounts/}
  has() { [[ -n $(gcloud billing budgets list --billing-account="$bill" --filter="displayName=$1" --format='value(name)' 2>/dev/null) ]]; }
  has hana || quiet gcloud billing budgets create --billing-account="$bill" --display-name=hana --budget-amount=1 --filter-projects="projects/$PROJECT" \
    --threshold-rule=percent=0.01 --threshold-rule=percent=1.0 --quiet ||
    echo '요금 알림을 만들지 못했습니다. docs/deploy.md의 "돈이 안 나가게 하는 장치"를 보고 직접 만드세요.'
  has hana-stop || stop_at_free "$bill" ||
    echo '멈춤 장치를 만들지 못했습니다. docs/deploy.md의 "돈이 안 나가게 하는 장치"를 보고 직접 만드세요. Activate는 그다음에 누르세요.'
}

# Google counts list prices here, as if nothing were free. The free part of a month is worth 4.77 dollars of the one server and 4.54 of the other.
# 152E-C115-5142 is Cloud Run. gcloud cannot make one of these yet, so this asks Google directly. The key goes in where a list of running programs does not show it.
stop_at_free() {
  local said
  said=$(curl -sS --fail-with-body -X POST "https://billingbudgets.googleapis.com/v1/billingAccounts/$1/budgets" \
    -K <(printf 'header = "Authorization: Bearer %s"\n' "$(gcloud auth print-access-token)") \
    -H "x-goog-user-project: $PROJECT" -H 'content-type: application/json' --data @- 2>&1 <<JSON
{
  "displayName": "hana-stop",
  "amount": { "specifiedAmount": { "currencyCode": "USD", "units": "4" } },
  "budgetFilter": { "projects": ["projects/$NUMBER"], "services": ["services/152E-C115-5142"], "calendarPeriod": "MONTH", "creditTypesTreatment": "EXCLUDE_ALL_CREDITS" },
  "thresholdRules": [
    { "thresholdPercent": 0.5, "spendBasis": "CURRENT_SPEND" },
    { "thresholdPercent": 0.8, "spendBasis": "CURRENT_SPEND" },
    { "thresholdPercent": 1.0, "spendBasis": "CURRENT_SPEND" }
  ],
  "notificationsRule": { "enableProjectLevelRecipients": true },
  "spendCap": { "inputState": "CONFIGURED" }
}
JSON
  ) || { echo "$said"; return 1; }
}

mail() {
  known_database
  echo 'Gmail 주소와 앱 비밀번호(16자)를 적으세요. 앱 비밀번호는 https://myaccount.google.com/apppasswords 에서 만듭니다.'
  local from password
  read -rp 'Gmail 주소: ' from
  read -rsp '앱 비밀번호: ' password
  echo
  password=${password//[[:space:]]/}
  [[ $from == ?*@?*.?* && $password =~ ^[a-z]{16}$ ]] || stop '주소나 앱 비밀번호가 아닙니다. 평소에 쓰는 비밀번호가 아니라 앱 비밀번호 16자입니다.'
  keep_secret $SMTP_SECRET "smtps://${from//@/%40}:$password@smtp.gmail.com"
  role secret $SMTP_SECRET "$SERVER" roles/secretmanager.secretAccessor
  gcloud run services update hana --region="$REGION" --update-env-vars="MAIL_FROM=$from" --update-secrets=SMTP_URL=$SMTP_SECRET:latest --quiet
  say '됐습니다. 거래처 하나의 이메일을 내 주소로 적고 발주를 한 통 보내 보세요.'
}

import() {
  [[ -f ${1:-} ]] || stop '파일이 없습니다: bash deploy/google.sh import items.xlsx'
  known_database
  mkdir -p private
  [[ $1 -ef private/items.xlsx ]] || cp "$1" private/items.xlsx
  tool npm run import -- /private/items.xlsx --dry
  local yes
  read -rp '이대로 넣을까요? (y/N) ' yes
  [[ $yes == y ]] || stop '넣지 않았습니다.'
  tool npm run import -- /private/items.xlsx
}

# What is in use now stays in the database under another name, which the tool prints.
restore() {
  known_database
  if [[ $1 == before_* ]]; then
    tool npm run restore -- "$1"
  else
    [[ -n $1 ]] && quiet gcloud storage ls "gs://$BACKUPS/$1" || { gcloud storage ls "gs://$BACKUPS/*.dump"; stop '위의 백업 가운데 하나를 적으세요: bash deploy/google.sh restore hana-2026-12-30-0340.dump'; }
    mkdir -p private
    gcloud storage cp "gs://$BACKUPS/$1" private/ --quiet
    tool npm run restore -- "/private/$1"
  fi
  # The server looks for unfinished work only when it starts, and it starts anew only when a setting changed.
  gcloud run services update hana --region="$REGION" --update-env-vars="RESTORED=$(date +%Y%m%d_%H%M%S)" --quiet
  say "$1 을(를) 되살렸고, 서버가 이제 그것을 씁니다."
}

everything() {
  say '1/5 Google 기능 켜기'
  gcloud services enable run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com secretmanager.googleapis.com \
    cloudscheduler.googleapis.com storage.googleapis.com iam.googleapis.com cloudresourcemanager.googleapis.com cloudbilling.googleapis.com billingbudgets.googleapis.com --quiet ||
    stop '결제 계정이 이 프로젝트에 연결되어 있는지 보세요: https://console.cloud.google.com/billing/projects'

  say '2/5 데이터베이스'
  if DATABASE_URL=$(secret $DB_SECRET); then
    export DATABASE_URL
    echo '전에 넣은 주소를 씁니다.'
  else
    ask_database
    keep_secret $DB_SECRET "$DATABASE_URL"
  fi
  places
  ZONE=
  if ! quiet gcloud run services describe hana --region="$REGION" || ! quiet gcloud scheduler jobs describe hana-backup --location=us-central1; then ask_time_zone; fi
  allow

  say '3/5 프로그램 만들기 (처음에는 5~10분)'
  build

  say '4/5 서버와 매일 백업'
  reader
  server
  backups
  budgets
  curl -fsS --retry 5 --retry-delay 3 "$ADDRESS/health" >/dev/null || stop "서버가 답하지 않습니다. 기록 보기: gcloud run services logs read hana --region=$REGION --limit=50"

  say '5/5 매장 계정'
  if [[ $(psql "$DATABASE_URL" -Atc 'select count(*) from store') == 0 ]]; then account; else echo '이미 있습니다.'; fi

  say '다 됐습니다. 이 주소를 휴대폰에서 여세요:'
  echo "$ADDRESS"
}

case ${1:-} in
  '') everything ;;
  account) known_database; account ;;
  import) import "${2:-}" ;;
  mail) mail ;;
  backup) known_database; gcloud run jobs execute hana-backup --region="$REGION" --wait --quiet && gcloud storage ls -l "gs://$BACKUPS/*.dump" ;;
  restore) restore "${2:-}" ;;
  *) stop "모르는 명령입니다: $1" ;;
esac
