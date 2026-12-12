import { chromium, devices } from '@playwright/test'
import { writeFile } from 'node:fs/promises'

// Measures browser event arrival to the canvas glow draw command. Display scanout
// and the audio output hardware lie outside the browser's observable timeline.
const browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH})
try {
  const report = []
  for (const origin of process.argv.slice(2)) {
    const context = await browser.newContext({...devices['iPhone 13'],viewport:{width:844,height:320},serviceWorkers:'block'})
    const page = await context.newPage()
    await page.addInitScript(() => {
      let pressed
      window.glowDelay = []
      window.addEventListener('pointerdown', event => {
        if (event.target instanceof HTMLCanvasElement) pressed = performance.now()
      }, true)
      const draw = CanvasRenderingContext2D.prototype.fillRect
      CanvasRenderingContext2D.prototype.fillRect = function(x,y,w,h) {
        draw.call(this,x,y,w,h)
        if (pressed !== undefined && h === 83 && this.fillStyle instanceof CanvasGradient) {
          window.glowDelay.push(performance.now()-pressed)
          pressed = undefined
        }
      }
    })
    await page.goto(origin)
    for (const name of ['进入回路','开始演奏']) await page.getByRole('button',{name}).click()
    await page.getByRole('button',{name:/^演奏/}).click()
    await page.getByRole('button',{name:'启动演奏'}).click()
    await page.getByRole('button',{name:'Ⅱ 暂停'}).waitFor()
    for (let i=0;i<16;i++) {
      await page.touchscreen.tap(350,216)
      await page.waitForTimeout(320)
    }
    const samples=await page.evaluate(()=>window.glowDelay)
    if(samples.length!==16) throw new Error('Missing glow draws: '+samples.length)
    const sorted=[...samples].sort((a,b)=>a-b)
    report.push({origin,samples,medianMs:(sorted[7]+sorted[8])/2,p95Ms:sorted[15]})
    await context.close()
  }
  await writeFile('docs/evidence/rounds/input-draw.json',JSON.stringify(report,null,2)+'\n')
} finally {await browser.close()}
