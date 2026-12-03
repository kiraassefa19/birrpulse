#!/usr/bin/env bash
# Creates the upload key for Google Play and writes keystore.properties. Run once, then BACK UP the .jks and passwords
# somewhere safe (a password manager and an offline copy). Losing it is recoverable through Play App Signing, but slow.
set -euo pipefail
cd "$(dirname "$0")/.."

KEYSTORE="${1:-$HOME/.birrpulse/birrpulse-upload.jks}"
ALIAS="birrpulse-upload"
mkdir -p "$(dirname "$KEYSTORE")"
[ -e "$KEYSTORE" ] && { echo "Already exists: $KEYSTORE (not overwriting)"; exit 1; }

read -r -s -p "Choose a keystore password (6+ chars): " PASS; echo
read -r -s -p "Repeat it: " PASS2; echo
[ "$PASS" = "$PASS2" ] || { echo "Passwords differ"; exit 1; }
read -r -p "Your name or organisation for the certificate: " DNAME

keytool -genkeypair -v -storetype PKCS12 -keystore "$KEYSTORE" -alias "$ALIAS" \
  -keyalg RSA -keysize 2048 -validity 10000 -storepass "$PASS" -keypass "$PASS" \
  -dname "CN=$DNAME, O=$DNAME, C=ET"

umask 077
cat > keystore.properties <<PROPS
storeFile=$KEYSTORE
storePassword=$PASS
keyAlias=$ALIAS
keyPassword=$PASS
PROPS
echo "Created $KEYSTORE and keystore.properties. Back both up now."
