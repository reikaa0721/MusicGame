import { test, expect, webkit, devices } from '@playwright/test'

test('WebKit mobile layout, MP3 transport and offline service worker', async () => {
  test.skip(process.env.RUN_WEBKIT !== '1', 'Opt-in WebKit engine test')
  const browser = await webkit.launch()
  const context = await browser.newContext({
    ...devices['iPhone 13'],
    viewport: { width: 844, height: 390 },
  })
  try {
    const page = await context.newPage()
    await page.goto(process.env.BASE_URL ?? 'http://127.0.0.1:3000')
    await page.getByRole('button', { name: '进入回路' }).click()
    await page.getByRole('button', { name: '开始演奏' }).click()
    await expect(page.getByRole('heading', { name: 'VIOLET SIGNAL' })).toBeVisible()
    await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller), {}, { timeout: 20000 })
    await page.getByRole('button', { name: /离线/ }).click()
    await expect(page.getByText('VIOLET SIGNAL 已可离线演奏')).toBeVisible({ timeout: 15000 })
    await context.setOffline(true)
    await page.reload()
    await page.getByRole('button', { name: '进入回路' }).click()
    await page.getByRole('button', { name: '新手训练' }).click()
    await page.getByRole('button', { name: '开始练习' }).click()
    await page.getByRole('button', { name: '启动演奏' }).click()
    await expect(page.getByRole('button', { name: 'Ⅱ 暂停' })).toBeVisible()
    await page.setViewportSize({ width: 390, height: 844 })
    await expect(page.getByRole('heading', { name: '横握设备，接入回路' })).toBeVisible()
    await expect(page.locator('.stage-overlay h2')).toHaveText('讯号已暂停')
    await page.setViewportSize({ width: 844, height: 390 })
    await page.getByRole('button', { name: '继续游玩' }).click()
    await expect(page.getByRole('heading', { name: '演奏完成' })).toBeVisible({ timeout: 17000 })
  } finally {
    await context.close()
    await browser.close()
  }
})
