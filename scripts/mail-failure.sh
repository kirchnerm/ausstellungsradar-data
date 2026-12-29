#!/bin/bash
# Von systemd (OnFailure) aufgerufen: schickt das Log des letzten Laufs der Unit $1 per Mail.
set -euo pipefail
UNIT="$1"
ID="$(systemctl show -p InvocationID --value "$UNIT")"
journalctl -u "$UNIT" "_SYSTEMD_INVOCATION_ID=$ID" -o cat --no-pager | tail -n 80 \
  | "$(dirname "$0")/mail.sh" "Ausstellungsradar: täglicher Lauf fehlgeschlagen"
