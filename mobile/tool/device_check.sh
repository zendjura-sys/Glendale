#!/usr/bin/env bash
# Run with ANDROID_SERIAL set if more than one device is connected.
set -euo pipefail
app=online.gamecon.app
command -v adb >/dev/null || { echo "Android platform-tools (adb) required" >&2; exit 1; }
adb get-state | grep -qx device
if [[ "$(adb shell getprop ro.kernel.qemu | tr -d '\r')" == 1 ]]; then
    echo "Connect a physical Android phone" >&2
    exit 1
fi
adb shell dumpsys package "$app" | grep -E 'version(Name|Code)='
for key in system:font_scale secure:accessibility_enabled global:animator_duration_scale; do
    printf '%s ' "$key"
    adb shell settings get "${key%:*}" "${key#*:}"
done
# Do not reset system statistics or collect UI text, account names or logs.
for sample in before after; do
    echo "$sample"
    adb shell dumpsys gfxinfo "$app" | grep -E 'Total frames rendered|Janky frames|percentile:'
    if [[ "$sample" == before ]]; then
        read -r -p 'Scroll the lobby, profile, feed, chat, music, cinema, servers and settings, then press Enter. '
    fi
done
