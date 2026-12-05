#!/usr/bin/env bash
# APK Android de test (debug) dans un conteneur jetable, sans rien installer sur le serveur :
#   VITE_API_ORIGIN=https://app.maisonbeauxlieux.com COWORKING_BUILD_VERSION=native npm run coworking:build
#   docker run --rm -v "$PWD/apps/coworking:/w/apps/coworking" node:24-bookworm-slim sh -c "cd /w/apps/coworking && npx cap sync android"
#   docker run --rm -v "$PWD:/w" -v "$PWD/script/coworking-android-build.sh:/build.sh:ro" eclipse-temurin:21-jdk bash /build.sh
# Résultat : apps/coworking/android/app/build/outputs/apk/debug/app-debug.apk (clé de débogage, jamais pour le Play Store).
# L'installation du SDK accepte la licence du SDK Android de Google : accord donné par la direction le 05/12/2026.
set -eu
apt-get update -qq >/dev/null && DEBIAN_FRONTEND=noninteractive apt-get install -y -qq unzip curl >/dev/null 2>&1
export ANDROID_HOME=/opt/sdk ANDROID_SDK_ROOT=/opt/sdk
mkdir -p $ANDROID_HOME/cmdline-tools && cd /tmp
URL=https://dl.google.com/android/repository/$(curl -s https://dl.google.com/android/repository/repository2-3.xml | grep -o 'commandlinetools-linux-[0-9]*_latest.zip' | sort -t- -k3 -n | tail -1)
echo "outils : $URL"
curl -s -o tools.zip "$URL" && unzip -q tools.zip -d $ANDROID_HOME/cmdline-tools && mv $ANDROID_HOME/cmdline-tools/cmdline-tools $ANDROID_HOME/cmdline-tools/latest
SDKM=$ANDROID_HOME/cmdline-tools/latest/bin/sdkmanager
# Licence du SDK Android acceptée sur accord explicite de l'utilisateur (05/12/2026).
yes | $SDKM --licenses >/dev/null 2>&1 || true
$SDKM --list 2>/dev/null | grep -E "^\s+platforms;android-3[5-9]|^\s+build-tools;3[5-9]" | head -8 || true
$SDKM "platform-tools" "platforms;android-37" 2>&1 | tail -2
cd /w/apps/coworking/android
chmod +x gradlew
./gradlew --no-daemon -q assembleDebug 2>&1 | tail -30
ls -la app/build/outputs/apk/debug/
