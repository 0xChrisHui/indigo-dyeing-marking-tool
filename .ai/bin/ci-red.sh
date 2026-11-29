#!/usr/bin/env bash
# Exit 0 for the requested content failure (default) or conflict on this PR and SHA.
# Exit 1 for any other or missing result.
set -euo pipefail

pr=${1:-}
kind=${2:-red}
[[ "$pr" =~ ^[1-9][0-9]*$ ]] || exit 1
[[ "$kind" == red || "$kind" == conflict ]] || exit 1
result_file=$(git rev-parse --git-path cezar-ci-result)
sha=$(git rev-parse HEAD)
[[ -f "$result_file" && "$(cat "$result_file")" == "$kind $pr $sha" ]]
