#!/bin/bash
# Films the duo's scenes at full size, one at a time, each tried up to three times (a kart scene
# now and then fails to seat a driver). From the repo's root: `shoot.sh [scene...]`, every scene
# with none named. Rolls land in packages/client/film/out/duo/, each scene's log beside them.
scenes=("$@")
[ ${#scenes[@]} -eq 0 ] && scenes=(orbit-1 orbit-2 orbit-3 orbit-4 orbit-5 orbit-6 face eyes back brawl race air leap duel goliath standoff)
out=packages/client/film/out/duo
size=${SIZE:-1080x1920}
scale=${SCALE:-1}
mkdir -p $out
for scene in "${scenes[@]}"; do
  for try in 1 2 3; do
    if DENSE=${DENSE:-240} SHOTS=$scene npm run film -- duo --size "$size" --scale "$scale" > $out/$scene.log 2>&1; then
      echo "$scene ok (try $try)"
      break
    fi
    echo "$scene failed (try $try): $out/$scene.log"
  done
done
