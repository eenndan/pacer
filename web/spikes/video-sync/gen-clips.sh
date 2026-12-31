#!/usr/bin/env bash
# Synthetic GoPro-like clips for spike (c). NO real footage.
# Each frame carries a 16-bit binary frame counter (LSB first, 16 square blocks across the
# top-left half of the frame, luma 16/235) + a drawtext "frame / timecode" for humans.
# usage: gen-clips.sh OUTDIR [FFMPEG]   (OUTDIR must be a fresh mktemp -d dir)
set -euo pipefail
OUT=${1:?outdir}
FF=${2:-/Users/daniil/Developer/pacer/.pixi/envs/default/bin/ffmpeg}
FONT=/System/Library/Fonts/Supplemental/Arial.ttf

# name W H fps dur gop vcodec-args...
mk() {
  local name=$1 W=$2 H=$3 R=$4 D=$5 G=$6; shift 6
  local f="$OUT/$name.mp4"
  [[ -e $f ]] && { echo "exists: $f" >&2; return 1; }
  local BW=$((W / 2)) BH=$((W / 32))
  "$FF" -hide_banner -loglevel error -nostdin \
    -f lavfi -i "testsrc2=s=${W}x${H}:r=${R}:d=${D}" \
    -f lavfi -i "nullsrc=s=512x32:r=${R}:d=${D}" \
    -f lavfi -i "sine=f=440:sample_rate=48000:d=${D}" \
    -filter_complex "[1]format=gray,geq=lum='16+219*mod(floor(N/pow(2,floor(X/32))),2)',scale=${BW}:${BH}:flags=neighbor,format=yuv420p[bar];\
[0][bar]overlay=0:0,drawtext=fontfile=${FONT}:text='%{frame_num}  %{pts\:hms}':x=w*0.05:y=h*0.2:fontsize=h/10:fontcolor=white:box=1:boxcolor=black[v]" \
    -map '[v]' -map 2 "$@" -g "$G" -c:a aac -b:a 128k -ar 48000 -ac 2 "$f"
  echo "made $f"
}

# GoPro-like: keyframe every ~0.5 s (H.264) / ~1 s (HEVC); GoPro-ish bitrates.
mk h264_1080p60 1920 1080 60 60 30 -c:v libx264 -profile:v high -preset veryfast -b:v 45M -pix_fmt yuv420p
mk h264_4k30 3840 2160 30 60 15 -c:v h264_videotoolbox -profile:v high -b:v 60M -pix_fmt yuv420p
mk hevc_main_4k60 3840 2160 60 60 60 -c:v hevc_videotoolbox -profile:v main -b:v 100M -pix_fmt yuv420p -tag:v hvc1
mk hevc_main10_4k60 3840 2160 60 60 60 -c:v hevc_videotoolbox -profile:v main10 -b:v 100M -pix_fmt p010le -tag:v hvc1
mk hevc_main_5k30 5312 2988 30 60 30 -c:v hevc_videotoolbox -profile:v main -b:v 120M -pix_fmt yuv420p -tag:v hvc1
# the long one: 12 min 1080p60 H.264 at GoPro bitrate (~4 GB) for deep seeks
mk h264_1080p60_long 1920 1080 60 720 30 -c:v h264_videotoolbox -profile:v high -b:v 45M -pix_fmt yuv420p
