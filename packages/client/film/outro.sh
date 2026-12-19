#!/usr/bin/env bash
set -eu
here=$(dirname "$0")
width=${2:-1080}
height=${3:-1920}
short=$((width < height ? width : height))
pixel=$(((short + 60) / 120))
ffmpeg -v error -f lavfi -i "color=0x0b0a10:size=${width}x${height}:rate=60,format=rgb24" \
  -ignore_loop 0 -i "$here/../src/assets/elizabeth-walk.gif" -i "$here/wordmark.png" \
  -filter_complex "
    [1]scale=iw*$pixel:ih*$pixel:flags=neighbor[walk];
    [2]scale=$((short * 5 / 9)):-1:flags=lanczos[type];
    [0][walk]overlay=(W-w)/2:H/2-h+2*$pixel:format=rgb[scene];
    [scene][type]overlay=(W-w)/2:H/2+$short/18:format=rgb,fade=in:d=0.3" \
  -t 4 -c:v libx264rgb -crf 0 -preset fast "${1:-outro.mp4}"
