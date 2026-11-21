#!/usr/bin/env bash
set -euo pipefail

# Development only; scope DDL to the new support tables and refuse interactive
# schema changes rather than assuming all schema drift is part of this task.
npm run db:support < /dev/null
npm run db:agenda < /dev/null
npm run db:review < /dev/null
