#!/usr/bin/env bash
# Single-computer coordination for the watchdog and release manager; never used as a remote fence.
set -euo pipefail
owner=${1:?owner}; execution=${2:?execution ID}; branch=${3:?branch}
shift 3
[[ "$owner" == watchdog || "$owner" == release-manager ]]
git check-ref-format "refs/heads/$branch"
[[ "$#" -gt 0 ]]
repo=Chancecmh1019/Folia
[[ "$(git remote get-url --push origin)" == "https://github.com/$repo.git" ]]
[[ "$(realpath "$(git rev-parse --git-common-dir)")" == /workspace/shared/folia/Folia/.git ]]
shared=/workspace/shared/folia
# Never replace this inode; held by the command for the whole write operation including its children.
exec 9<>"$shared/.engineering-write.lock"
flock -n 9 || exit 75
meta=$(mktemp "$shared/.engineering-lease.XXXXXX")
trap 'rm -f -- "$meta" "$shared/.engineering-write.lease.json"' EXIT
python3 - "$owner" "$execution" "$repo" "$branch" >"$meta" <<'PY'
import datetime, json, sys
owner, execution, repository, branch = sys.argv[1:]
print(json.dumps(dict(owner=owner, execution=execution, repository=repository, branch=branch,
    started=datetime.datetime.now(datetime.timezone.utc).isoformat(),
    recovery="No time-based takeover; the kernel releases the lock when all holders exit. Metadata alone never permits writes.")))
PY
mv -- "$meta" "$shared/.engineering-write.lease.json"
"$@"
