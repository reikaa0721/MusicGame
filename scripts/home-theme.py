"""Harbour Lights — 16 bars at 100 BPM. Wrap release tails across the loop."""
from pathlib import Path
import subprocess
import numpy as np

rate = 32000
beat = 0.6
mix = np.zeros((round(64 * beat * rate), 2))
chords = [(50,57,61,64,66), (52,59,62,66,68), (49,56,59,64,68), (54,61,64,68,69),
          (50,57,61,64,66), (52,59,62,66,68), (45,52,56,61,64), (49,56,59,65,68)]
melody = [
    [78,0,81,80,76,0,73,0], [71,0,76,78,80,0,76,0],
    [73,0,76,0,80,81,80,76], [78,0,0,0,73,0,76,0],
    [78,0,81,85,83,0,81,0], [80,0,76,0,71,73,76,0],
    [73,0,71,69,76,0,73,0], [68,0,73,0,77,0,0,0],
]
noise = np.random.default_rng(238)

def add(at, samples, pan=0):
    start = round(at * beat * rate) % len(mix)
    stereo = samples[:,None] * [1-pan, 1+pan]
    size = min(len(samples), len(mix)-start)
    mix[start:start+size] += stereo[:size]
    mix[:len(samples)-size] += stereo[size:]

def voice(at, key, level, decay, pan=0, soft=False):
    t = np.arange(round(rate*decay*5))/rate
    phase = 2*np.pi*440*2**((key-69)/12)*t
    tone = np.sin(phase) + .28*np.sin(phase*2.003)*np.exp(-6*t) + .12*np.sin(phase*3)*np.exp(-10*t)
    add(at,level*tone*np.minimum(1,t*(7 if soft else 550))*np.exp(-t/decay)*np.minimum(1,(t[-1]-t)*60),pan)

for bar in range(16):
    start = 4*bar
    chord = chords[bar%8]
    for i, pitch in enumerate(chord[1:]):
        voice(start+i*.042,pitch,.066,1.15,(i-1.5)*.35,True)
    for i, pitch in enumerate(melody[bar%8]):
        if pitch:
            at = start + i/2
            voice(at,pitch,.16,.34,.08)
            voice(at+.75,pitch,.034,.43,-.6)
    for pos in [0,2.5]:
        voice(start+pos,chord[0]-12,.19,.49)
    for i in range(4):
        t = np.arange(rate//4)/rate
        if i%2==0:
            add(start+i,.23*np.sin(2*np.pi*(60*t+2.8*(1-np.exp(-80*t))))*np.exp(-19*t))
        elif 3<bar<15:
            add(start+i,.06*noise.normal(size=len(t))*np.exp(-29*t))
        if 3<bar<15:
            add(start+i+.5,.021*np.diff(noise.normal(size=len(t)+1))*np.exp(-58*t),.32)
            voice(start+i+.5,chord[1+i%3]+12,.058,.135,-.38)

pcm = (mix/np.abs(mix).max()*29000).astype('<i2')
subprocess.run(['ffmpeg','-loglevel','error','-y','-f','s16le','-ar',str(rate),'-ac','2','-i','-',
                '-b:a','112k',str(Path('public')/'theme.mp3')],input=pcm.tobytes(),check=True)
