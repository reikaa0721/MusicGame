"""Build the guest charts from the distributed recordings. Requires FFmpeg, NumPy and SciPy."""
import json
import subprocess
from pathlib import Path
import numpy as np
from scipy.signal import find_peaks

# Arrangement cues in beats; the embedded groove returns after each breakdown.
SONGS = {
    "elevate": (174, [32, 96, 192, 320], [64, 160, 256, 416], 0.5),
    "glitch": (160, [64, 192, 352, 480], [128, 288, 448, 576], 0.25),
    "led": (120, [16, 64, 112], [48, 96, 160], 0.5),
}
for ident, (bpm, starts, ends, expert_grid) in SONGS.items():
    sr, hop, width = 22050, 110, 1024
    y = np.frombuffer(subprocess.check_output(["ffmpeg", "-loglevel", "error", "-i",
        "public/audio/" + ident + ".mp3", "-ac", "1", "-ar", str(sr), "-f", "f32le", "-"]), dtype="<f4")
    beat_sec = 60 / bpm
    frames = np.lib.stride_tricks.sliding_window_view(np.pad(y, width//2), width)[::hop]
    spectrum = np.abs(np.fft.rfft(frames * np.hanning(width))).astype("float32")
    changes = np.maximum(0, np.diff(np.log1p(3*spectrum), axis=0, prepend=0))
    # Separate piano/lead attacks from the kick and snare layer.
    lead = changes[:, 9:100].mean(axis=1)
    drum = changes[:, :9].mean(axis=1) + changes[:, 120:270].mean(axis=1)
    envelope = lead + drum * 0.17
    peaks = find_peaks(envelope, distance=8, prominence=np.percentile(envelope, 45)*0.45)[0]
    events = []
    for i in peaks:
        t = i*hop/sr
        beat = t/beat_sec
        if not 3 <= beat <= len(y)/sr/beat_sec-2:
            continue
        # Look just beyond the transient for the strongest tonal partial.
        pitch = spectrum[i:i+10, 9:70].mean(axis=0).argmax()+9
        events.append((beat, float(lead[i]), float(drum[i]), int(pitch)))
    compiled = []
    for difficulty in range(3):
        notes = []
        last_lane = -1
        for bar in range(int(len(y)/sr/beat_sec/4)+1):
            active = any(a <= bar*4 < z for a,z in zip(starts, ends))
            grid = [1, 0.5, expert_grid if active else 0.5][difficulty]
            section = [e for e in events if bar*4 <= e[0] < (bar+1)*4]
            slots = {}
            for beat, mel, perc, pitch in section:
                slot = round(beat/grid)*grid
                if abs(beat-slot)>min(0.20,grid*0.44) or slot>=(bar+1)*4:
                    continue
                strength = mel + perc * [0.035, 0.14, 0.24][difficulty]
                if slot not in slots or strength>slots[slot][0]:
                    slots[slot] = (strength, beat, pitch)
            count = [2, 4 if active else 3, 7 if active else 4][difficulty]
            selected = sorted(sorted(slots.values(), reverse=True)[:count], key=lambda e:e[1])
            for j, (_, beat, pitch) in enumerate(selected):
                lane = int(np.clip(np.log2(pitch/9)*1.45,0,3))
                if lane==last_lane and difficulty and j%2: lane = (lane+2)%4
                last_lane = lane
                kind = 2 if difficulty and active and j==len(selected)-1 and bar%4==3 else 0
                notes.append([round(beat,4),lane,kind])
        for i, note in enumerate(notes[:-1]):
            gap=notes[i+1][0]-note[0]
            if gap>=1.5 and int(note[0]/4)%4==2:
                note[2]=1
                note.append(round(min(2,gap-0.4),3))
        compiled.append(notes)
    Path("lib/music/"+ident+".json").write_text(json.dumps(compiled,separators=(",",":"))+"\n")
    print(ident, len(y)/sr/beat_sec, [len(level) for level in compiled])
