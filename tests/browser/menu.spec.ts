import { test, expect, devices } from '@playwright/test'

test('first touch starts the theme, song selection releases it, mute persists', async ({browser}) => {
  const context = await browser.newContext({...devices['iPhone 13'], viewport:{width:844,height:390}})
  try {
    const page = await context.newPage()
    await page.addInitScript(() => {
      const start = AudioBufferSourceNode.prototype.start
      AudioBufferSourceNode.prototype.start = function(...args) {
        if (this.loop) {
          const root = document.documentElement
          root.dataset.theme = 'playing'
          root.dataset.duration = String(this.buffer?.duration)
          this.addEventListener('ended', () => {root.dataset.theme = 'stopped'})
        }
        start.apply(this,args)
      }
    })
    await page.goto('/')
    const root = page.locator('html')
    await page.getByRole('button',{name:'进入回路'}).tap()
    await expect(root).toHaveAttribute('data-theme','playing',{timeout:15000})
    expect(Number(await root.getAttribute('data-duration'))).toBeCloseTo(38.4, 0)
    await page.getByRole('button',{name:'开始演奏'}).tap()
    await expect(root).toHaveAttribute('data-theme','stopped')
    await page.getByRole('button',{name:'返回',exact:true}).tap()
    await expect(root).toHaveAttribute('data-theme','playing')
    await page.getByRole('button',{name:'设置',exact:true}).tap()
    await expect(root).toHaveAttribute('data-theme','stopped')
    await page.getByRole('slider',{name:/主界面音乐/}).fill('0')
    await page.reload()
    await page.getByRole('button',{name:'进入回路'}).tap()
    await page.getByRole('button',{name:'设置',exact:true}).tap()
    await expect(page.getByRole('slider',{name:/主界面音乐/})).toHaveValue('0')
  } finally { await context.close() }
})
