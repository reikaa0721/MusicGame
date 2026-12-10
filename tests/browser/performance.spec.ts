import { test, expect, devices } from '@playwright/test'
import { writeFile } from 'node:fs/promises'

test('game frame pacing, transferred resources, low CPU and weak networking', async ({
  browser,
}, testInfo) => {
  const context = await browser.newContext({
    ...devices['Pixel 7'],
    viewport: { width: 915, height: 412 },
    serviceWorkers: 'block',
  })
  const page = await context.newPage()
  const client = await context.newCDPSession(page)
  await client.send('Network.enable')
  await client.send('Network.emulateNetworkConditions', {
    offline: false,
    latency: 160,
    downloadThroughput: 187500,
    uploadThroughput: 93750,
  })
  await page.goto('/')
  await page.getByRole('button', { name: '进入回路' }).click()
  await page.getByRole('button', { name: '新手训练' }).click()
  await page.getByRole('button', { name: '开始练习' }).click()
  const clock = Date.now()
  await page.getByRole('button', { name: '启动演奏' }).click()
  await expect(page.getByRole('button', { name: 'Ⅱ 暂停' })).toBeVisible({ timeout: 30000 })
  const readyAfterMs = Date.now() - clock
  const measure = () =>
    page.evaluate(async () => {
      const intervals: number[] = []
      await new Promise<void>((resolve) => {
        let first = 0,
          previous = 0
        function sample(now: number) {
          if (!first) first = now
          if (previous) intervals.push(now - previous)
          previous = now
          if (now - first < 1800) requestAnimationFrame(sample)
          else resolve()
        }
        requestAnimationFrame(sample)
      })
      const sorted = intervals.toSorted((a, b) => a - b)
      return {
        frames: intervals.length,
        fps: Math.round((1000 * intervals.length) / intervals.reduce((a, b) => a + b, 0)),
        p95FrameMs: sorted[Math.floor(sorted.length * 0.95)],
        longFrames: intervals.filter((time) => time > 33).length,
      }
    })
  const normal = await measure()
  await client.send('Emulation.setCPUThrottlingRate', { rate: 4 })
  const throttled = await measure()
  const resources = await page.evaluate(() => {
    const entries = performance.getEntriesByType('resource') as PerformanceResourceTiming[]
    const audio = entries.filter((entry) => entry.name.includes('/audio/'))
    return {
      totalTransferBytes: entries.reduce((sum, entry) => sum + entry.transferSize, 0),
      audioBodyBytes: audio.reduce((sum, entry) => sum + entry.decodedBodySize, 0),
      audioFetches: audio.filter((entry) => entry.transferSize > 0).length,
      navigationDomContentLoadedMs: Math.round(
        (performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming)
          .domContentLoadedEventEnd
      ),
    }
  })
  const report = {
    viewport: '915×412 Pixel 7 emulation',
    context: 'headless Chromium',
    weakNetwork: '160 ms RTT, 1.5 Mbit/s down, 0.75 Mbit/s up',
    readyAfterMs,
    normal,
    throttled,
    resources,
  }
  expect(normal.frames).toBeGreaterThan(25)
  expect(throttled.frames).toBeGreaterThan(10)
  expect(resources.audioBodyBytes).toBeGreaterThan(600_000)
  await testInfo.attach('performance', {
    body: JSON.stringify(report, null, 2),
    contentType: 'application/json',
  })
  if (process.env.CAPTURE === '1')
    await writeFile('artifacts/performance.json', JSON.stringify(report, null, 2) + '\n')
  await context.close()
})

test('PWA can reload and play a downloaded song offline', async ({ browser }) => {
  const context = await browser.newContext({
    ...devices['iPhone 13'],
    viewport: { width: 844, height: 390 },
  })
  const page = await context.newPage()
  await page.goto('/')
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready
  })
  await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller))
  await page.getByRole('button', { name: '进入回路' }).click()
  await page.getByRole('button', { name: '开始演奏' }).click()
  await page.getByRole('button', { name: /离线/ }).click()
  await expect(page.getByText('VIOLET SIGNAL 已可离线演奏')).toBeVisible({ timeout: 15000 })
  expect(await page.evaluate(async () => Boolean(await caches.match('/audio/violet.mp3')))).toBe(true)
  await context.setOffline(true)
  await page.reload()
  await page.getByRole('button', { name: '进入回路' }).click()
  await page.getByRole('button', { name: '开始演奏' }).click()
  await page.getByRole('button', { name: /演奏 ↗/ }).click()
  await page.getByRole('button', { name: '启动演奏' }).click()
  await expect(page.getByRole('button', { name: 'Ⅱ 暂停' })).toBeVisible()
  await context.close()
})
