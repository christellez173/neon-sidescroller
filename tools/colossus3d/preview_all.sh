#!/bin/bash
# low-res preview of every anim + contact sheets
B=/tmp/blender-dl/blender-4.2.9-linux-x64/blender
OUT=/workspace/sprite-candidates/colossus3d/atlas-build/preview
cd "$(dirname "$0")"
ANIMS=${1:-'"idle","walk","run","slam","pound","sweep","grab","throw","charge","breath","rain","leap","magnet","grind","burst","summon","gthrow","whip","hurt","transform","meltdown","death"'}
$B -b -P render.py -- "{\"anims\":[$ANIMS],\"out\":\"$OUT\",\"pct\":30,\"samples\":4}" > $OUT/log.txt 2>&1
for d in $OUT/*/; do n=$(basename $d); [ -f $d/anchors.json ] && python3 sheet.py $d 0.3 $OUT/sheet_$n.png >/dev/null; done
echo PREVIEW DONE
