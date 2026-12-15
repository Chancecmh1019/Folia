#!/usr/bin/env bash
# This historical entry point intentionally cannot publish or create a tag.
printf '%s\n' 'Retired: use the verified Folia Integration Build artifact, then run project/verify-web-release.cjs before release.' >&2
exit 2
