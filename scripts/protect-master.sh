#!/usr/bin/env bash
# Run once by the owner of the repository: nothing reaches master except by a pull request whose checks passed.
# Needs gh, signed in as the owner. To undo it: GitHub > Settings > Rules > Rulesets > Protect master.
set -euo pipefail
repo="${1:-$(gh repo view --json nameWithOwner --jq .nameWithOwner)}"
if gh api "repos/$repo/rulesets" --jq '.[]|.name+" "+.enforcement' | grep -q "^Protect master "; then
  gh api "repos/$repo/rulesets" --jq '.[]|select(.name=="Protect master")|"Already there on '"$repo"', "+.enforcement'
else gh api --method POST "repos/$repo/rulesets" --input - --jq '"Rule set on: " + .source + " (" + .enforcement + ")"' <<'JSON'
{
  "name": "Protect master",
  "target": "branch",
  "enforcement": "active",
  "conditions": { "ref_name": { "include": ["~DEFAULT_BRANCH"], "exclude": [] } },
  "rules": [
    { "type": "deletion" },
    { "type": "non_fast_forward" },
    { "type": "pull_request", "parameters": {
      "required_approving_review_count": 0, "dismiss_stale_reviews_on_push": false,
      "require_code_owner_review": false, "require_last_push_approval": false,
      "required_review_thread_resolution": false } },
    { "type": "required_status_checks", "parameters": {
      "strict_required_status_checks_policy": false,
      "required_status_checks": [{ "context": "checks" }] } }
  ]
}
JSON
fi
# Lets "gh pr merge --auto" wait for the checks, then merge by itself.
gh api --method PATCH "repos/$repo" -F allow_auto_merge=true --jq '"Auto-merge allowed: " + (.allow_auto_merge|tostring)'
