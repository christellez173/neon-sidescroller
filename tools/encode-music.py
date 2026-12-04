#!/usr/bin/env python3
"""Cut Kevin MacLeod cues into seamless (or faded) AAC loops for Neon Overdrive X."""
import json, subprocess, tempfile
from pathlib import Path
import numpy as np

SRC = Path("/workspace/sidescroller/music-candidates/raw/src")
OUT = Path("/workspace/sidescroller/assets/music")
SR = 44100
XFADE = 0.8

CUES = [
    # name, source file, start, end (end is exclusive, before loop trim)
    ("foundry-start", "Distant_Tension.mp3", 2.0, 48.0),
    ("foundry-build", "Constancy_Part_Two.mp3", 2.0, 58.0),
    ("yard-start", "Dark_Fog.mp3", 4.0, 52.0),
    ("yard-build", "The_Escalation.mp3", 185.0, 245.0),
    ("approach", "Ghost_Processional.mp3", 1.0, 40.0),
    ("battle", "Final_Battle_of_the_Dark_Wizards.mp3", 108.0, 168.0),
    ("victory", "Final_Battle_of_the_Dark_Wizards.mp3", 258.0, 271.4),
]

def load(path, start, dur):
    raw = tempfile.NamedTemporaryFile(suffix=".f32", delete=False)
    raw.close()
    subprocess.run([
        "ffmpeg", "-y", "-hide_banner", "-loglevel", "error",
        "-ss", f"{start:.3f}", "-t", f"{dur:.3f}", "-i", str(path),
        "-ac", "2", "-ar", str(SR), "-f", "f32le", raw.name,
    ], check=True)
    data = np.fromfile(raw.name, dtype=np.float32)
    Path(raw.name).unlink(missing_ok=True)
    if data.size % 2: data = data[:-1]
    return data.reshape(-1, 2)

def save_wav(path, samples):
    # 24-bit wav via ffmpeg
    raw = tempfile.NamedTemporaryFile(suffix=".f32", delete=False)
    raw.write(samples.astype(np.float32).tobytes()); raw.close()
    subprocess.run([
        "ffmpeg", "-y", "-hide_banner", "-loglevel", "error",
        "-f", "f32le", "-ar", str(SR), "-ac", "2", "-i", raw.name,
        "-c:a", "pcm_s16le", str(path),
    ], check=True)
    Path(raw.name).unlink(missing_ok=True)

def peak_norm(x, peak=0.89):
    p = np.max(np.abs(x)) or 1.0
    if p > peak:
        x = x * (peak / p)
    return x

def make_loop(body):
    xf = int(XFADE * SR)
    if body.shape[0] < xf * 3:
        raise SystemExit("region too short for loop")
    fade_in = np.linspace(0, 1, xf, dtype=np.float32)[:, None]
    fade_out = 1 - fade_in
    head, mid, tail = body[:xf], body[xf:-xf], body[-xf:]
    mixed = tail * fade_out + head * fade_in
    out = np.vstack([mixed, mid])
    return peak_norm(out)

def make_sting(body):
    n = body.shape[0]
    fi = int(0.12 * SR); fo = int(1.2 * SR)
    body = body.copy()
    if fi < n:
        body[:fi] *= np.linspace(0, 1, fi, dtype=np.float32)[:, None]
    if fo < n:
        body[-fo:] *= np.linspace(1, 0, fo, dtype=np.float32)[:, None]
    else:
        body *= np.linspace(1, 0, n, dtype=np.float32)[:, None]
    return peak_norm(body)

def encode_m4a(wav, m4a):
    subprocess.run([
        "ffmpeg", "-y", "-hide_banner", "-loglevel", "error",
        "-i", str(wav), "-c:a", "aac", "-b:a", "96k", "-movflags", "+faststart",
        str(m4a),
    ], check=True)

def main():
    OUT.mkdir(parents=True, exist_ok=True)
    manifest = {"sampleRate": SR, "cues": {}}
    for name, src, t0, t1 in CUES:
        srcp = SRC / src
        body = load(srcp, t0, t1 - t0)
        loop = name != "victory"
        audio = make_loop(body) if loop else make_sting(body)
        wav = OUT / f"{name}.wav"
        m4a = OUT / f"{name}.m4a"
        save_wav(wav, audio)
        encode_m4a(wav, m4a)
        wav.unlink()
        dur = audio.shape[0] / SR
        size = m4a.stat().st_size
        manifest["cues"][name] = {
            "file": f"assets/music/{name}.m4a",
            "loop": loop,
            "duration": round(dur, 3),
            "source": src.replace("_", " ").replace(".mp3", ""),
            "excerpt": [t0, t1],
            "bytes": size,
        }
        print(f"{name:16s} {dur:6.2f}s  {size/1024:7.1f} KB  loop={loop}")
    (OUT / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n")
    total = sum(c["bytes"] for c in manifest["cues"].values())
    print(f"TOTAL {total/1024:.1f} KB")

if __name__ == "__main__":
    main()
