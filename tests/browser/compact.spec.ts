import { test, expect, devices } from '@playwright/test'

for (const standalone of [false, true]) {
  test('iPhone landscape visible viewport and install hint, standalone=' + standalone, async ({browser}) => {
    const height = standalone ? 390 : 300
    const context = await browser.newContext({...devices['iPhone 13'], viewport:{width:844,height},screen:{width:844,height:390}})
    try {
      const page = await context.newPage()
      if (standalone) await page.addInitScript(() => {
        const query = window.matchMedia.bind(window)
        window.matchMedia = q => q === '(display-mode: standalone)' ? query('(min-width: 0px)') : query(q)
      })
      await page.goto('/')
      const hint = page.getByRole('button', {name:/想隐藏 Safari/})
      if (standalone) await expect(hint).toHaveCount(0)
      else {
        await hint.click()
        await page.reload()
        await expect(hint).toHaveCount(0)
      }
      for (const name of ['进入回路','开始演奏']) await page.getByRole('button',{name}).click()
      await page.getByRole('tab',{name:'ELEVATE',exact:true}).click()
      await expect(page.getByRole('link',{name:/Fupi/})).toBeVisible()
      await page.getByRole('button',{name:'试听',exact:true}).click()
      await expect(page.getByRole('button',{name:'停止试听'})).toBeVisible()
      await page.getByRole('button',{name:/^演奏/}).click()
      await page.getByRole('button',{name:'启动演奏'}).click()
      const pause = page.getByRole('button',{name:'Ⅱ 暂停'})
      await expect(pause).toBeInViewport()
      const size=await page.locator('canvas[aria-label]').boundingBox()
      expect(size!.height).toBeLessThanOrEqual(height)
      expect(await page.evaluate(()=>document.documentElement.scrollHeight)).toBeLessThanOrEqual(height)
      await pause.click()
      await expect(page.getByRole('heading',{name:'讯号已暂停'})).toBeVisible()
    } finally { await context.close() }
  })
}
