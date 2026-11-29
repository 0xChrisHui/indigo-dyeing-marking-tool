#!/usr/bin/env bash
set -euo pipefail
umask 077
cd -- "$(dirname -- "${BASH_SOURCE[0]}")/../.."
action=${1:-}
case "$action" in --list|--remove|--set) ;; *) echo 'Usage: sync.sh --list|--set|--remove' >&2; exit 2 ;; esac
source_file=local/vercel-env.txt
[[ -f "$source_file" && ! -L "$source_file" ]] || { echo 'Prepare a private local/vercel-env.txt.' >&2; exit 1; }
[[ "$(stat -c '%a' "$source_file" 2>/dev/null || stat -f '%Lp' "$source_file")" == 600 ]] ||
  { echo 'Restrict local/vercel-env.txt to mode 600.' >&2; exit 1; }
if [[ "$action" != --list ]]; then
  version=$(vercel --version 2>&1 | sed -nE 's/^[^0-9]*([0-9]+\.[0-9]+\.[0-9]+).*$/\1/p' | head -1)
  node -e 'const [a,b] = (process.argv[1] ?? "").split(".").map(Number); if (!(a > 64 || (a === 64 && b >= 6))) process.exit(1);' "$version" ||
    { echo 'Install Vercel CLI 64.6.0 or later.' >&2; exit 1; }
fi
allowed=$(node --input-type=module <<'JS'
import { readFileSync } from "node:fs";
const manifest = JSON.parse(readFileSync("env.manifest.json", "utf8"));
const automatic = new Set([...manifest.modes.preview.required, ...manifest.modes.preview.optional]);
console.log(manifest.modes["manual-test"].optional.filter((key) => !automatic.has(key)).join("\n"));
JS
)
declare -a keys=()
declare -a values=()
declare -A seen=()
while IFS= read -r line || [[ -n "$line" ]]; do
  [[ -z "$line" || "$line" == '#'* ]] && continue
  key=${line%%=*}
  [[ "$key" =~ ^[A-Z][A-Z_0-9]*$ && "$line" == *=* && -z "${seen[$key]:-}" ]] ||
    { echo 'Use distinct NAME=value entries.' >&2; exit 1; }
  if [[ "$key" != TARGET_KIND ]] && ! grep -Fxq -- "$key" <<<"$allowed"; then
    printf 'Variable %s is not a manual branch setting.\n' "$key" >&2
    exit 1
  fi
  value=${line#*=}
  if [[ "$key" == TARGET_KIND && "$value" != manual-test ]]; then
    echo 'Use TARGET_KIND=manual-test for this branch.' >&2
    exit 1
  fi
  [[ -n "$value" ]] || { printf 'Set the value for %s.\n' "$key" >&2; exit 1; }
  seen[$key]=1
  keys+=("$key")
  values+=("$value")
done < "$source_file"
for index in "${!keys[@]}"; do
  key=${keys[$index]}
  variable_type=secret
  if [[ "$key" == TARGET_KIND || "$key" == EXPECTED_BLOB_*_STORE_ID ]]; then variable_type=config; fi
  case "$action" in
    --list) printf '%s  Preview / manual-test\n' "$key" ;;
    --set) vercel env add "$key" --environment preview --git-branch manual-test --type "$variable_type" --force < <(printf '%s' "${values[$index]}") ;;
    --remove) vercel env remove "$key" --environment preview --git-branch manual-test --yes ;;
  esac
done
