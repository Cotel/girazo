// @ts-nocheck: es una partitura, no código de la mesa.
// Marea, la música de Girazo: re mayor, 96 pulsos por minuto, 180 segundos que
// enlazan con su principio. Es la partitura de quien la compuso, sin tocar una
// nota: aquí solo se le ha quitado la segunda pieza. Viaja como texto a otro
// hilo, así que no puede usar nada de fuera de la función.
export function marea() {
  const rate = 32400, beat = 20250, frames = 180 * rate
  const left = new Float32Array(frames), right = new Float32Array(frames)
  const tau = 2 * Math.PI
  const sine = Float32Array.from({ length: 65536 }, (_, i) => Math.sin(tau * i / 65536))
  const sin = phase => sine[phase & 65535]
  const pitch = midi => 440 * 2 ** ((midi - 69) / 12) * 65536 / rate
  const position = time => (Math.round((time - 6.32) * beat) + frames) % frames
  const glide = x => x >= 1 ? 1 : x * x * (3 - 2 * x)

  // Two bars per line. Bass, three held voices, five piano keys, figure.
  const score=[
    [38,54,57,61,[50,57,61,64,66],0],
    [38,52,57,61,[52,57,61,64,69],1],
    [37,52,57,59,[52,57,59,64,69],2],
    [35,50,54,57,[50,54,57,61,66],3],
    [31,50,54,59,[50,54,59,62,69],1],
    [42,52,57,62,[52,57,62,64,69],0],
    [40,50,54,59,[50,55,59,62,66],3],
    [33,52,55,59,[52,55,59,62,64],2],

    [35,50,57,61,[50,54,57,61,66],4],
    [42,52,57,61,[52,57,61,64,69],1],
    [31,50,57,59,[50,57,59,62,66],2],
    [33,52,55,62,[52,55,59,62,67],4],
    [38,54,57,61,[54,57,61,64,69],0],
    [37,52,57,59,[52,57,59,64,69],3],
    [35,50,54,57,[50,54,57,61,66],1],
    [35,50,54,57,[47,50,54,57,62],5],

    [40,50,55,59,[47,52,55,59,66],5],
    [40,50,54,59,[50,52,54,59,62],3],
    [31,50,54,59,[50,54,57,59,62],0],
    [31,50,52,58,[50,52,57,58,62],5],
    [42,50,52,57,[50,54,57,62,64],1],
    [35,50,54,57,[47,50,54,57,61],3],
    [40,50,55,59,[47,52,55,59,66],2],
    [33,52,55,59,[52,55,59,62,64],0],

    [31,50,54,59,[54,59,62,66,69],4],
    [33,52,55,59,[55,59,62,64,71],2],
    [42,52,57,61,[52,57,61,64,69],1],
    [35,50,57,61,[54,57,61,62,69],4],
    [40,50,55,59,[55,59,62,66,71],0],
    [38,54,57,61,[54,57,61,64,69],4],
    [37,52,57,59,[52,57,59,64,71],3],
    [35,50,54,57,[50,54,57,61,66],2],

    [31,50,54,59,[50,54,59,62,69],3],
    [38,52,57,61,[50,57,61,64,66],1],
    [40,50,54,59,[50,55,59,62,66],4],
    [42,52,57,61,[52,57,61,64,69],0],
    [35,50,54,57,[50,54,57,61,66],2],
    [31,50,54,59,[50,54,59,62,69],0],
    [33,52,55,59,[52,55,59,62,64],5],
    [33,52,57,62,[52,57,59,62,64],1]
  ]
  const rolling = [
    '0231421313203241','1320312421304123','0312321402314231',
    '2130423103121321','1024132031423120','0120312121032012'
  ]
  // A melody entry is [two-bar cell, pickup in eighths, pairs of pitch and
  // duration in eighths]. Zero is a rest, and phrases may cross bar lines.
  const tide = [
    [0,5,'66 3 69 4 76 3 73 2 71 3 69 5 0 2 64 4'],
    [2,3,'64 2 69 3 71 5 0 1 73 2 71 4 66 6'],
    [4,6,'71 3 69 2 66 5 64 3 62 6'],
    [6,4,'66 4 67 2 71 5 69 5 64 7'],
    [9,9,'69 3 73 2 76 4 74 5 71 3 69 6'],
    [11,4,'67 2 69 4 71 4 64 3 66 7'],
    [13,6,'64 3 69 4 71 3 73 4 69 3 66 5'],
    [18,6,'66 4 62 5 64 6 0 3 57 5'],
    [23,11,'64 2 69 3 71 6 74 3 69 4 66 3 67 5'],
    [25,9,'71 2 74 3 76 5 73 4 69 6'],
    [27,5,'66 3 69 4 76 3 74 2 71 4 67 5'],
    [29,1,'69 4 73 2 76 6 0 2 73 2 71 4 69 6'],
    [33,10,'66 3 64 4 62 5 59 3 64 5'],
    [36,5,'66 3 69 4 73 3 71 2 69 4 66 6']
  ]
  function piano(time, note, touch, length) {
    const step = pitch(note), count = Math.round(beat * length / 2)
    const velocity = touch / 60, level = .34 * velocity * (1.1 - (note-54)*.012)
    const pan = (note-59)*.020
    const decay = Math.exp(-(1/1.53 + (note-60)*.015) / rate)
    const fade = Math.exp(-1 / (.42*rate))
    let body = level, tine = velocity * velocity, pos = position(time)
    for (let i=0; i<count; i++) {
      const p = i*step
      const colour = sin(2.003*p) * (1200+4900*tine) + sin(1.001*p)*2100
      const bell = .18*tine*sin(3.986*p + 2300*sin(2.01*p)) + .07*tine*sin(6.83*p)
      const reed = sin(p+colour) + .21*sin(2*p+colour*.51) + .14*sin(1.0018*p)
      const env = glide(i/850)*glide((count-i)/7800)
      const value = body*env*(reed+bell)*(.95+.05*sin(i*6.6))
      left[pos] += value*(1-pan)
      right[pos] += value*(1+pan)
      body *= decay
      tine *= fade
      if (++pos===frames) pos=0
    }
  }

  function sustain(time, note, voice, bar, beats) {
    const bass = voice===0, step = pitch(note)
    const overlap = bass ? .32 : 2.67
    const count = Math.round((beats+overlap)*beat), edge = overlap*beat
    let pos = position(time-overlap/2)
    const level = bass ? .143 : .062
    const phase = bar*9321+voice*16423
    const pan = [0,-.29,.29,0][voice]
    for (let i=0; i<count; i++) {
      const p = step*i+phase
      const envelope = glide(Math.min(i,count-i)/edge)*level
      const breath = sin(phase+.186*i)
      const a = bass ? sin(p)+.36*sin(2*p)+.12*sin(3*p)+.03*sin(5*p)
        : .59*sin(p+1150*breath)+.32*sin(p*1.0021)+.26*sin(p*.9974)
          +(.19+.08*breath)*sin(2*p)+.083*sin(3*p)+.04*sin(4.005*p)
      left[pos] += a*envelope*(1-pan)
      right[pos] += a*envelope*(1+pan)
      if (++pos===frames) pos=0
    }
  }

  function melody(time,note,duration){
    const step=pitch(note), count=duration*beat*.5
    let pos=position(time)
    for(let i=0;i<count;i++){
      const swell=glide(i/3000)*glide((count-i)/6700)
      const p=step*i + 830*glide(i/12300)*sin(i*9.35)
      const tone=sin(p)+.21*sin(2*p+400*sin(p))+.095*sin(3*p)+.043*sin(4*p)
      const value=.194*swell*(.82+.18*glide((count-i)/count))*tone
      left[pos]+=value*.97
      right[pos]+=value*1.03
      if(++pos===frames)pos=0
    }
  }

  const starts=[]
  let time=0
  score.forEach((bar,k)=>{
    if([15,16,21,30].includes(k))return
    starts[k]=time
    const beats=8
    for(let v=1;v<4;v++)sustain(time,bar[v],v,k,beats)
    sustain(time,bar[0],0,k,beats)
    const keys=bar[4], line=rolling[bar[5]]
    const accents=[36,27,30,26,33,26,30,25]
    for(let j=0;j<beats*2;j++){
      const t=time+j*.5, dynamic=(k>=15&&k<23)?.77:1
      const note=keys[+line[j%16]]
      piano(t+(j%2)*.013,note,accents[j%8]*dynamic,3.25)
    }
    time+=beats
  })
  for(const [k,pickup,part] of tide){
    let onset=starts[k]+pickup/2
    const notes=part.split(' ').map(Number)
    for(let j=0;j<notes.length;j+=2){
      if(notes[j])melody(onset,notes[j],notes[j+1])
      onset+=notes[j+1]/2
    }
  }
  // Modulated taps follow whole cycles. A damped, orthogonal feedback
  // network runs through the final 12 seconds before writing frame zero.
  const history = new Float32Array(4096)
  const lines = [1301,1559,1789,2017,2269,2459,2741,3163].map(n=>new Float32Array(n))
  const cursors = new Int32Array(8), taps = new Float32Array(8)
  const feedback = lines.map(x=>Math.exp(-6.908*x.length/(rate*4.9)))
  function chorus(head, delay){
    const t=head-delay, a=Math.floor(t)
    return history[a&4095]*(1-(t-a))+history[(a+1)&4095]*(t-a)
  }
  let power=0, low=0
  for(let i=-12*rate;i<frames;i++){
    const j=i<0?frames+i:i
    const mono=(left[j]+right[j])*.5
    low+=.022*(mono-low)
    const send=mono-.77*low
    history[i&4095]=send
    const angle=i*65536/frames
    const l=chorus(i,648+99*sin(angle*23)+29*sin(angle*47))
    const r=chorus(i,837+111*sin(angle*19+21845)+32*sin(angle*41))
    let sum=0
    for(let h=0;h<8;h++){
      taps[h]+=.48*(lines[h][cursors[h]]-taps[h])
      sum+=taps[h]
    }
    for(let h=0;h<8;h++){
      const input=history[(i-853-h*201)&4095] + .24*(h%2?l:r)
      lines[h][cursors[h]]=(sum*.25-taps[h])*feedback[h]+input*(h%2?-.5:.5)
      if(++cursors[h]===lines[h].length)cursors[h]=0
    }
    if(i<0)continue
    left[i]+=.32*l+.26*(taps[0]+taps[3]-taps[4]-taps[7])
    right[i]+=.32*r+.26*(taps[1]-taps[2]+taps[5]-taps[6])
    power+=left[i]*left[i]+right[i]*right[i]
  }
  const scale=.085/Math.sqrt(power/(2*frames))
  for(let i=0;i<frames;i++){
    left[i]*=scale
    right[i]*=scale
  }
  // Keep the cut inside the written phrase, away from a local accent.
  function energy(channel,from){
    let sum=0
    for(let i=0;i<rate/10;i++) sum+=channel[(from+i+frames)%frames]**2
    return sum
  }
  let best=Infinity, cut=0
  for(let offset=0;offset<rate*.41;offset+=17){
    let cost=0
    for(const x of [left,right]){
      const before=energy(x,offset-rate/10),after=energy(x,offset)
      cost+=Math.abs(Math.log(after/before))+10*Math.abs(x[offset]-x[(offset+frames-1)%frames])
    }
    if(cost<best){best=cost;cut=offset}
  }
  for(const x of [left,right]){
    const head=x.slice(0,cut)
    x.copyWithin(0,cut)
    x.set(head,frames-cut)
  }
  return {left,right,rate}
}
