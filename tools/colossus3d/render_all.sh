#!/bin/bash
# final frames: 2 blender processes in parallel
B=/tmp/blender-dl/blender-4.2.9-linux-x64/blender
OUT=/workspace/sprite-candidates/colossus3d/atlas-build/frames
cd "$(dirname "$0")"; mkdir -p $OUT
G1='"idle","walk","run","slam","pound","sweep","grab","throw","charge","breath","rain"'
G2='"leap","magnet","grind","burst","summon","gthrow","whip","hurt","transform","meltdown","death"'
$B -b -P render.py -- "{\"anims\":[$G1],\"out\":\"$OUT\",\"pct\":80,\"samples\":16}" > $OUT/log1.txt 2>&1 &
$B -b -P render.py -- "{\"anims\":[$G2],\"out\":\"$OUT\",\"pct\":80,\"samples\":16}" > $OUT/log2.txt 2>&1 &
wait; echo RENDER ALL DONE
