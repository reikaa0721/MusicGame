"""Render the original Starwave soundtrack. Requires NumPy and FFmpeg."""
import numpy as np
from pathlib import Path
import subprocess

RATE = 32000
TRACKS = [
    ("violet", 168, 0, "art"), ("afterglow", 144, 3, "bass"),
    ("redshift", 182, 2, "core"), ("nocturne", 102, 5, "piano"),
    ("aphelion", 150, 7, "trance"), ("undertow", 174, 8, "dnb"),
    ("ignition", 190, 9, "hard"), ("glass", 128, 11, "electro"),
    ("polaris", 160, 4, "art"), ("return", 152, 6, "bass"),
]
PROGRESSIONS = [
    [(0,3,7,10),(8,12,15,19),(3,7,10,14),(10,14,17,21)],
    [(0,4,7,11),(7,11,14,18),(9,12,16,19),(5,9,12,16)],
    [(0,3,7,12),(5,8,12,15),(8,12,15,19),(7,11,14,17)],
]
MELODIES = [
    [2, 0, 1, 3, 2, 1, 0, 2], [0, 1, 3, 2, 1, 3, 2, 0],
    [3, 2, 1, 0, 3, 1, 2, 1], [0, 2, 1, 3, 2, 0, 1, 2],
]

def render(index, ident, bpm, root, style):
    step = 60 / bpm
    mix = np.zeros((round(256 * step * RATE), 2), np.float32)
    random = np.random.default_rng(index + 782)

    def add(beat, duration, voice, level, midi=0, pan=0):
        start = round(beat * RATE * step)
        size = min(len(mix) - start, round(duration * RATE))
        if size <= 0:
            return
        t = np.arange(size) / RATE
        phase = 2 * np.pi * (440 * 2 ** ((midi - 69) / 12)) * t
        if voice == "kick":
            value = np.sin(2*np.pi*(45*t + 5*(1-np.exp(-55*t)))) * np.exp(-16*t)
        elif voice == "snare":
            noise = random.normal(0,1,size)
            value = (noise*.38 + np.sin(2*np.pi*185*t)*.4) * np.exp(-27*t)
        elif voice == "hat":
            noise = random.normal(0,1,size)
            value = np.diff(noise, prepend=0) * np.exp(-55*t) * .4
        elif voice == "pad":
            value = (np.sin(phase) + .27*np.sin(phase*1.004) + .24*np.sin(phase*2)) * np.minimum(t*8,1)
        elif voice == "piano":
            value = (np.sin(phase) + .42*np.sin(phase*2.002)*np.exp(-4*t) + .16*np.sin(phase*3.01)*np.exp(-10*t)) * np.exp(-2.9*t)
        elif voice == "bass":
            value = np.tanh(1.5*np.sin(phase) + .6*np.sin(phase*2) + .2*np.sin(phase*3)) * np.exp(-3*t)
        else:
            value = (np.sin(phase + .6*np.sin(phase*2)*np.exp(-5*t))+.14*np.sin(phase*3)) * np.exp(-4*t)
        envelope = np.minimum(1,t*1800) * np.minimum(1,(t[-1]-t)*80)
        signal = value * envelope * level
        mix[start:start+size,0] += signal * (1-pan)
        mix[start:start+size,1] += signal * (1+pan)

    for bar in range(64):
        section = bar//8
        accent = section in (2,4,6)
        chord = PROGRESSIONS[index%3][bar%4]
        beat = bar*4
        melodic = style == "piano"
        for note in chord:
            add(beat,step*4.25,"pad",.027 if melodic else .039,48+root+note,(note%3-1)*.25)
        if not melodic and section not in (0,3,7):
            kicks = (0,1,2,3) if style in ("hard","trance","core") else (0,2.5) if style == "dnb" else (0,2)
            for pulse in kicks:
                add(beat+pulse,.28,"kick",.48)
            for pulse in (1,3):
                add(beat+pulse,.18,"snare",.30)
            for pulse in np.arange(.5,4,.5 if accent else 1):
                add(beat+pulse,.11,"hat",.12,pan=(-1)**round(pulse*2)*.35)
        pulses = (0,1.5,3) if melodic else (0,1,2.5,3) if style == "dnb" else (0,1,2,3)
        if accent and not melodic:
            pulses = tuple(np.arange(0,4,.5))
        phrase = MELODIES[(index+bar//4)%4]
        for pos, pulse in enumerate(pulses):
            pitch = 60+root+chord[phrase[(pos+bar%2)%8]]
            if section == 0 or section == 7:
                pitch -= 12
            voice = "piano" if melodic or section==3 else "lead"
            add(beat+pulse,step*(2.8 if melodic else .86),voice,.15 if melodic else .11,pitch,(pos%3-1)*.17)
            add(beat+pulse+.375,step*.85,voice,.035,pitch,.48)
        if not melodic:
            for pulse in ((0,.75,1.5,2,2.75,3.5) if accent else (0,2)):
                add(beat+pulse,step*.74,"bass",.19,36+root+chord[0])
    mix *= np.minimum(1,np.arange(len(mix))[::-1]/(RATE*2))[:,None]
    pcm = (np.tanh(mix*1.28)*32767).astype("<i2")
    subprocess.run(["ffmpeg","-hide_banner","-loglevel","error","-y","-f","s16le","-ar",str(RATE),"-ac","2","-i","-","-c:a","libmp3lame","-b:a","80k",str(Path("public/audio") / f"{ident}.mp3")],input=pcm.tobytes(),check=True)

if __name__ == "__main__":
    for values in enumerate(TRACKS):
        index, track = values
        render(index,*track)
        print(track[0],flush=True)
