#!/usr/bin/env bash
# Chạy từ checkout sau khi build đúng source của SHA. Có thể chạy nền rồi chờ exit code.
# gate-snapshot.sh <sha> [port] [đường dẫn dist đã build]
set -euo pipefail

if (( $# < 1 || $# > 3 )); then
  echo "Usage: $0 <sha> [port=4344] [built-dist=dist]" >&2
  exit 2
fi

sha=$(git rev-parse --verify "$1^{commit}")
port=${2:-4344}
built_dist=$(realpath -- "${3:-dist}")
repo=$(git rev-parse --show-toplevel)
cd "$repo"

if [[ ! $port =~ ^[1-9][0-9]{3,4}$ ]] || (( port > 65535 || port == 4340 || port == 4343 || port == 4350 )); then
  echo "Chọn port snapshot riêng ngoài 4340, 4343 và 4350." >&2
  exit 2
fi
test -s "$built_dist/_headers"
test -s "$built_dist/app/sw.js"
test -x node_modules/.bin/playwright

snapshot_root=${GATE_SNAPSHOT_ROOT:-/tmp/studio-split-run}
mkdir -p -- "$snapshot_root"
snap="$(realpath -- "$snapshot_root")/snap-$sha"
mkdir -- "$snap" # Giữ nguyên snapshot và log của SHA đã chạy.
started=$(date -Iseconds)
SECONDS=0
stage=snapshot-setup
server_pid=
test_pid=
record_stage() {
  printf '%s\t%s\t%s\t%s\t%s\n' "$stage" "$1" "$started" "$(date -Iseconds)" "$SECONDS" >> "$snap/timing.tsv"
  stage=
}
cleanup() {
  rc=$?
  trap - EXIT
  for pid in "$test_pid" "$server_pid"; do
    [[ -n $pid ]] || continue
    kill "$pid" 2>/dev/null || true
    wait "$pid" 2>/dev/null || true
  done
  if [[ -n $stage ]]; then
    record_stage "$rc"
  fi
  exit "$rc"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

cp -a --reflink=auto -- "$built_dist" "$snap/dist"
git archive "$sha" | tar -xf - -C "$snap"
ln -s "$repo/node_modules" "$snap/node_modules"
cd "$snap"

url="http://127.0.0.1:$port"
node tools/serve-dist.mjs "$port" 127.0.0.1 > server.log 2>&1 &
server_pid=$!
for (( attempt = 0; attempt < 100; attempt++ )); do
  kill -0 "$server_pid" 2>/dev/null || { cat server.log >&2; exit 1; }
  if rg -qF "serving dist/ with _headers at $url" server.log &&
     curl -fsS --max-time 2 -D response-headers.log -o /dev/null "$url/app/" &&
     rg -qi '^Content-Security-Policy:' response-headers.log; then
    break
  fi
  sleep 0.1
done
if (( attempt == 100 )); then
  echo "Snapshot chưa sẵn sàng hoặc thiếu CSP tại $url/app/." >&2
  exit 1
fi

record_stage 0
printf 'Snapshot ready: %s (%s)\n' "$snap" "$url"

gate_rc=0
run_chromium() {
  stage=$1
  shift
  local rc=0
  started=$(date -Iseconds)
  SECONDS=0
  E2E_BASE_URL="$url" ./node_modules/.bin/playwright test --project=chromium "$@" --max-failures=3 --trace off --reporter=line > "$stage.log" 2>&1 &
  test_pid=$!
  wait "$test_pid" || rc=$?
  test_pid=
  record_stage "$rc"
  if (( gate_rc == 0 )); then
    gate_rc=$rc
  fi
}

run_chromium chromium-parallel --grep-invert @serial --workers=2
run_chromium chromium-serial --grep @serial --workers=1
exit "$gate_rc"
