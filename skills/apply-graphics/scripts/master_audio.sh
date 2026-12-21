#!/bin/bash
# Final audio master for a Borumi export.
#
# Borumi exports the mix in mono and has no stems, so the voice is treated on its own like this:
#   1. Duplicate the project in Borumi, delete every music and sound_effect segment in the copy
#      (ripple off, expand_groups off), export its audio as WAV  -> voice.wav
#   2. Export the real project's audio as WAV                    -> mix.wav
#   3. Export the real project's video                           -> raw.mp4
# Then:  master_audio.sh voice.wav mix.wav raw.mp4 final.mp4
#
# Chain on the voice: highpass, noise reduction, EQ, de-ess, light compression, then gain back to the
# voice's original loudness so the balance with the music does not move. The remix is then raised
# to -14 LUFS with a limiter (true peak at or under -1 dBTP). The video stream is copied.
set -euo pipefail
VOICE="$1"; MIX="$2"; RAW="$3"; OUT="$4"
TARGET="${TARGET:--14}"
[[ "$TARGET" =~ ^-?[0-9]+(\.[0-9]+)?$ ]] || { echo "TARGET must be a number of LUFS such as -14, not '$TARGET'" >&2; exit 1; }
W="$(mktemp -d)"; trap 'rm -rf "$W"' EXIT

lufs() { ffmpeg -hide_banner -nostats -i "$1" -vn -af ebur128=peak=true -f null - 2>&1 | grep -E "^ +I:" | tail -1 | awk '{print $2}'; }
# numbers reach Python as arguments, never as part of its source
minus() { python3 -c 'import sys; print(round(float(sys.argv[1]) - float(sys.argv[2]), 2))' "$1" "$2"; }
plus() { python3 -c 'import sys; print(round(float(sys.argv[1]) + float(sys.argv[2]), 2))' "$1" "$2"; }
close_enough() { python3 -c 'import sys; sys.exit(0 if abs(float(sys.argv[1])) <= 0.1 else 1)' "$1"; }
report() { ffmpeg -hide_banner -nostats -i "$1" -vn -af ebur128=peak=true -f null - 2>&1 | tail -14 | grep -E " I:|LRA:|Peak:" | tr -s ' ' | tr '\n' ' '; echo; }

[ -e "$OUT" ] && { echo "refusing to overwrite $OUT" >&2; exit 1; }

# music and effects bed = mix - voice (sample-aligned exports of the same timeline)
ffmpeg -y -loglevel error -i "$MIX" -i "$VOICE" -filter_complex "[1]volume=-1[v];[0][v]amix=inputs=2:normalize=0" "$W/bed.wav"

CHAIN="highpass=f=80,afftdn=nr=10:nf=-52:tn=1,equalizer=f=250:t=q:w=1.2:g=-2,equalizer=f=3000:t=q:w=1.0:g=1,deesser=i=0.55:m=0.5:f=0.45:s=o,acompressor=threshold=-16dB:ratio=2:attack=10:release=150:makeup=1"
ffmpeg -y -loglevel error -i "$VOICE" -af "$CHAIN" "$W/voice_fx.wav"
G=$(minus "$(lufs "$VOICE")" "$(lufs "$W/voice_fx.wav")")
ffmpeg -y -loglevel error -i "$W/voice_fx.wav" -i "$W/bed.wav" \
  -filter_complex "[0]volume=${G}dB[v];[v][1]amix=inputs=2:normalize=0" -c:a pcm_f32le "$W/pre.wav"

# raise to the target: the limiter eats a little, so step the gain until within 0.1 LU
g=$(minus "$TARGET" "$(lufs "$W/pre.wav")")
for _ in 1 2 3 4 5 6; do
  ffmpeg -y -loglevel error -i "$W/pre.wav" -af "volume=${g}dB,alimiter=limit=0.79:attack=5:release=80:level=false" -c:a pcm_s24le "$W/master.wav"
  d=$(minus "$TARGET" "$(lufs "$W/master.wav")")
  close_enough "$d" && break
  g=$(plus "$g" "$d")
done

ffmpeg -n -loglevel error -i "$RAW" -i "$W/master.wav" -map 0:v -map 1:a -c:v copy -c:a aac -b:a 256k -ac 2 \
  -movflags +faststart -shortest "$OUT"
echo "voice before: $(report "$VOICE")"
echo "final file:   $(report "$OUT")"
