#!/usr/bin/env bash
# Local-only, synthetic-data verification. No deployment or uploads.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
if [[ "$(node -p 'process.versions.node.split(".")[0]')" != 22 ]]; then
  echo 'Use Node.js 22 (project .nvmrc) before running this script.' >&2
  exit 1
fi
export VITE_COMPUTE_URL=''
export VITE_API_URL=''
mkdir -p test-artifacts
log="test-artifacts/portfolio-verification.log"
exec > >(tee "$log") 2>&1
printf 'Verification started: %s\n' "$(date -u '+%Y-%m-%dT%H:%M:%SZ')"
node --version
npm --version
npm ci
npm run typecheck
npm test
npm run build
for check in check-v14 check-v15 check-v16.1 check-v16.3 check-v16 check-v17 check-v18-m3; do
  node "scripts/$check.cjs"
done
npm run test:e2e
printf 'All requested frontend verification commands completed successfully.\n'
printf 'No AI reconstruction, server-side security, or clinical accuracy validation was performed.\n'
