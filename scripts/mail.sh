#!/bin/bash
# Schickt stdin als Mail an $RADAR_MAIL_TO (msmtp, Konto in /etc/msmtprc). Ohne Empfänger oder msmtp: nichts.
# Aufruf: echo "Text" | scripts/mail.sh "Betreff"
set -euo pipefail
[ -n "${RADAR_MAIL_TO:-}" ] && command -v msmtp >/dev/null || exit 0
SUBJECT="$(printf %s "$1" | base64 -w0)"
{
  printf 'To: %s\nSubject: =?UTF-8?B?%s?=\nMIME-Version: 1.0\nContent-Type: text/plain; charset=UTF-8\nContent-Transfer-Encoding: 8bit\n\n' "$RADAR_MAIL_TO" "$SUBJECT"
  cat
} | msmtp -t
