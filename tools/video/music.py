# Video maker: the background beat (our own, made from scratch here: no samples, nothing copied).
#   python music.py <seconds> <out.wav>
import numpy as np, sys
from scipy.signal import butter, sosfilt
from scipy.io import wavfile
SR=44100; BPM=118; beat=60/BPM
DUR=float(sys.argv[1]) if len(sys.argv)>1 else 28.0
N=int(SR*(DUR+2)); L=np.zeros(N); R=np.zeros(N)
rng=np.random.default_rng(7)
def add(sig,t,gain=1.0,pan=0.0):
    i=int(t*SR); n=min(len(sig),N-i)
    if n<=0: return
    L[i:i+n]+=sig[:n]*gain*(1-max(0,pan)); R[i:i+n]+=sig[:n]*gain*(1+min(0,pan))
def env(n,a=0.002,d=0.2):
    t=np.arange(n)/SR; e=np.minimum(1,t/a)*np.exp(-t/d); return e
def kick():
    n=int(0.45*SR); t=np.arange(n)/SR
    f=45+110*np.exp(-t*30); ph=2*np.pi*np.cumsum(f)/SR
    return np.sin(ph)*np.exp(-t*7)*1.0 + 0.3*np.sin(ph*2)*np.exp(-t*40)
def bp(x,lo,hi):
    sos=butter(2,[lo,hi],btype='band',fs=SR,output='sos'); return sosfilt(sos,x)
def hp(x,f):
    sos=butter(2,f,btype='high',fs=SR,output='sos'); return sosfilt(sos,x)
def lp(x,f):
    sos=butter(2,f,btype='low',fs=SR,output='sos'); return sosfilt(sos,x)
def clap():
    n=int(0.25*SR); x=rng.standard_normal(n); x=bp(x,900,3500)
    e=np.zeros(n); t=np.arange(n)/SR
    for o in (0,0.011,0.022): e+=np.where(t>=o,np.exp(-(t-o)*60),0)
    e+=np.exp(-t*14)*0.5
    return x*e*0.5
def hat(open_=False):
    n=int((0.18 if open_ else 0.05)*SR); x=hp(rng.standard_normal(n),7000)
    return x*env(n,0.001,0.06 if open_ else 0.015)*0.35
def note(f,dur,kind='saw'):
    n=int(dur*SR); t=np.arange(n)/SR
    if kind=='saw':
        x=sum(((2*((t*f*k*det)%1)-1)) for k,det in ((1,1),(1,1.006),(1,0.994)))/3
    else: x=np.sin(2*np.pi*f*t)
    return x
A=440.0
def hz(m): return A*2**((m-69)/12)
# progression Am F C G (2 bars each? 1 bar each)
prog=[(57,[57,60,64]),(53,[53,57,60]),(48,[52,55,60]),(55,[55,59,62])]
bar=4*beat
t=0.0; b=0
kicks=[]
while t<DUR:
    root,ch=prog[b%4]
    # pad chord, lowpassed, sidechained later
    pad=sum(note(hz(m+12),bar) for m in ch)/3
    pad=lp(pad,1800)*np.minimum(1,np.arange(len(pad))/SR/0.05)
    add(pad,t,0.16,0.0)
    for i in range(4):
        tb=t+i*beat
        add(kick(),tb,0.9); kicks.append(tb)
        if i in (1,3): add(clap(),tb,0.55)
        add(hat(),tb+beat/2,0.6,0.3)
        add(hat(),tb+beat/4*3,0.25,-0.3) if b>=1 else None
        # bass off-beat
        bn=note(hz(root-12),beat*0.45,'sin')+0.3*note(hz(root-12),beat*0.45,'saw')
        bn=lp(bn,600)*env(len(bn),0.005,0.18)
        add(bn,tb+beat/2,0.55)
    # little pluck melody
    mel=[ch[2]+12,ch[1]+12,ch[0]+24,ch[1]+12]
    for k,m in enumerate(mel):
        pl=note(hz(m),0.3,'saw'); pl=lp(pl,3000)*env(len(pl),0.002,0.09)
        add(pl,t+k*beat+beat*0.25,0.12,(-0.4 if k%2 else 0.4))
    t+=bar; b+=1
# sidechain duck on pad-ish: global gentle duck
duck=np.ones(N)
for k in kicks:
    i=int(k*SR); n=int(0.22*SR); tt=np.arange(n)/SR
    if i+n<N: duck[i:i+n]=np.minimum(duck[i:i+n],1-0.35*np.exp(-tt*14))
L*=duck; R*=duck
# fade out
fo=int(1.5*SR); e=int(DUR*SR)
L[e-fo:e]*=np.linspace(1,0,fo); R[e-fo:e]*=np.linspace(1,0,fo); L[e:]=0; R[e:]=0
m=np.stack([L,R],1)[:int(DUR*SR)]
m=m/np.max(np.abs(m))*0.85
wavfile.write(sys.argv[2] if len(sys.argv)>2 else 'music.wav',SR,(m*32767).astype(np.int16))
print('beat',beat)
