import { test, expect } from '@playwright/test'
import { writeFile } from 'node:fs/promises'

test('60 Hz and 120 Hz simulated renderer scheduling preserves judgments', async ({ browser }) => {
  const report = []
  for (const frequency of [60, 120]) {
    const context = await browser.newContext({ viewport: { width: 1000, height: 650 } })
    try {
      const page = await context.newPage()
      await page.addInitScript((frequency) => {
        localStorage.setItem('starwave-settings', JSON.stringify({ quality: 0 }))
        window.requestAnimationFrame = (callback) =>
          window.setTimeout(() => callback(performance.now()), 1000 / frequency)
        window.cancelAnimationFrame = (token) => window.clearTimeout(token)
        const play = AudioBufferSourceNode.prototype.start
        AudioBufferSourceNode.prototype.start = function (
          ...args: Parameters<AudioBufferSourceNode['start']>
        ) {
          if ((this.buffer?.duration ?? 0) > 1) Object.assign(window, { clockProbe: { context: this.context, start: args[0] ?? 0 } })
          play.apply(this, args)
        }
      }, frequency)
      await page.goto('/')
      await page.getByRole('button', { name: '进入回路' }).click()
      await page.getByRole('button', { name: '谱面工坊' }).click()
      await page.locator('input[type=file]').setInputFiles({
        name: 'frame-probe.json',
        mimeType: 'application/json',
        buffer: Buffer.from(
          JSON.stringify({
            beats: 8,
            tempo: [{ beat: 0, bpm: 120 }],
            notes: [{ beat: 5, lane: 0, kind: 'tap' }],
          })
        ),
      })
      await page.getByRole('button', { name: '测试谱面' }).click()
      await page.getByRole('button', { name: '启动演奏' }).click()
      await expect(page.getByRole('button', { name: 'Ⅱ 暂停' })).toBeVisible()
      const cadence = page.evaluate(async () => {
        const frames = await new Promise<number>((resolve) => {
          let first = 0
          let frameCount = 0
          const sample = (time: number) => {
            if (first === 0) first = time
            frameCount++
            if (time - first < 900) requestAnimationFrame(sample)
            else resolve(Math.round(((frameCount - 1) * 1000) / (time - first)))
          }
          requestAnimationFrame(sample)
        })
        return frames
      })
      const observedCallbackHz = await cadence
      const audioAdvanceAfterStall =
        frequency === 60
          ? await page.evaluate(() => {
              const clock = (
                window as Window & { clockProbe?: { context: BaseAudioContext; start: number } }
              ).clockProbe!
              const before = clock.context.currentTime
              const begin = performance.now()
              while (performance.now() - begin < 350) {}
              return Math.round((clock.context.currentTime - before) * 1000)
            })
          : null
      if (audioAdvanceAfterStall !== null) expect(audioAdvanceAfterStall).toBeGreaterThan(250)
      await page.waitForFunction(() => {
        const clock = (window as Window & { clockProbe?: { context: BaseAudioContext; start: number } })
          .clockProbe
        return Boolean(clock && clock.context.currentTime - clock.start >= 2.49)
      })
      await page.keyboard.press('d')
      await expect(page.getByRole('heading', { name: '演奏完成' })).toBeVisible({ timeout: 8000 })
      await expect(
        page.locator('.judgments div').filter({ hasText: 'PERFECT' }).locator('strong')
      ).toHaveText('1')
      report.push({ requestedHz: frequency, observedCallbackHz, perfect: 1, audioAdvanceAfterStall })
    } finally {
      await context.close()
    }
  }
  expect(report[1].observedCallbackHz).toBeGreaterThan(report[0].observedCallbackHz)
  if (process.env.CAPTURE === '1')
    await writeFile('artifacts/refresh.json', JSON.stringify(report, null, 2) + '\n')
})
