import { chromium, devices } from '@playwright/test'
import { writeFileSync } from 'node:fs'
import { chartFor, timeChart } from '../lib/chart'
import { tracks } from '../lib/catalog'

const track = tracks.find(item => item.id === 'redshift')!
const events = timeChart(chartFor(track, 2)).flatMap(note => {
  const path = note.kind === 'slide' ? [
    { t: note.end - 0.1, lane: note.to!, down: true, flick: false },
    { t: note.end - 0.06, lane: note.to!, down: false, flick: false },
  ] : []
  return [{ t: note.time, lane: note.lane, down: true, flick: note.kind === 'flick' },
    ...path, { t: note.end + 0.015, lane: note.lane, down: false, flick: false }]
}).sort((a,b) => a.t-b.t)
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH })
const rows = []
try {
  for (const cpu of (process.env.CPU ? [Number(process.env.CPU)] : [4,1])) for (const quality of (process.env.QUALITY ? [Number(process.env.QUALITY)] : [0,1,2,3])) for(let trial=1;trial<=3;trial++) {
    const context = await browser.newContext({ ...devices['Pixel 7'], viewport:{width:915,height:412}, serviceWorkers:'block' })
    const page = await context.newPage()
    await page.addInitScript('window.__name = fn => fn')
    await page.addInitScript(quality => {
      localStorage.setItem('starwave-settings', JSON.stringify({ quality }))
      const start = AudioBufferSourceNode.prototype.start
      AudioBufferSourceNode.prototype.start = function(...args) {
        if ((this.buffer?.duration ?? 0)>50) Object.assign(window,{transport:{ctx:this.context,start:args[0]??0}})
        start.apply(this,args)
      }
    },quality)
    await page.goto(process.env.BASE_URL!)
    await page.getByRole('button',{name:'进入回路'}).click()
    await page.getByRole('button',{name:'开始演奏'}).click()
    await page.getByRole('tab',{name:'RED SHIFT',exact:true}).click()
    await page.getByRole('button',{name:/EXPERT/}).click()
    await page.getByRole('button',{name:/^演奏/}).click()
    const cdp = await context.newCDPSession(page)
    await cdp.send('Emulation.setCPUThrottlingRate',{rate:cpu})
    await page.getByRole('button',{name:'启动演奏'}).click()
    await page.waitForFunction(()=> 'transport' in window)
    const metrics=await page.evaluate(async events=>{
      const transport=(window as unknown as {transport:{ctx:AudioContext;start:number}}).transport
      const samples:number[][]=[[],[],[]]
      let cursor=0, last=0
      const time=()=>transport.ctx.currentTime-transport.start
      const timer=setInterval(()=>{
        while(events[cursor] && events[cursor].t<=time()){
          const e=events[cursor++]
          window.dispatchEvent(new KeyboardEvent(e.down?'keydown':'keyup',{code:['KeyD','KeyF','KeyJ','KeyK'][e.lane],shiftKey:e.flick}))
        }
      },4)
      await new Promise<void>(resolve=>{
        function sample(now:number){
          const beat=time()*182/60
          for(const [i,start] of [4,64,96].entries()) if(last && beat>=start && beat<start+8) samples[i].push(now-last)
          last=now
          if(beat>=104){clearInterval(timer);resolve()} else requestAnimationFrame(sample)
        }
        requestAnimationFrame(sample)
      })
      return samples.map(values=>({frames:values.length,fps:Math.round(1000*values.length/values.reduce((a,b)=>a+b,0)),p95Ms:Math.round(values.toSorted((a,b)=>a-b)[Math.floor(values.length*.95)]*10)/10,over50ms:values.filter(x=>x>50).length}))
    },events)
    rows.push({quality,trial,cpu,metrics})
    writeFileSync(process.env.REPORT!,JSON.stringify(rows,null,2))
    await context.close()
  }
} finally {await browser.close()}
