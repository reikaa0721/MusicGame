import { test, expect, devices } from '@playwright/test'
import type { Page } from '@playwright/test'

async function open(page: Page) {
  await page.goto('/')
  await page.getByRole('button', { name: '进入回路' }).click()
  await expect(page.getByRole('button', { name: '开始演奏' })).toBeVisible()
}
async function back(page: Page) {
  await page.getByRole('button', { name: '返回', exact: true }).first().click()
}
async function capture(page: Page, file: string) {
  if (process.env.CAPTURE === '1')
    await page.screenshot({ path: 'artifacts/' + file + '.png', animations: 'disabled' })
}
test('desktop routes, rehearsal completion, editor import/export and settings', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/')
  await capture(page, 'desktop-opening')
  await page.getByRole('button', { name: '进入回路' }).click()
  await expect(page.getByRole('button', { name: '开始演奏' })).toBeVisible()
  await capture(page, 'desktop-home')
  await page.getByRole('button', { name: '游客档案' }).click()
  await expect(page.getByRole('heading', { name: '个人档案' })).toBeVisible()
  await page.getByRole('button', { name: '注册', exact: true }).click()
  await expect(page.getByRole('textbox', { name: '公开昵称' })).toBeVisible()
  await capture(page, 'desktop-profile')
  await back(page)
  await page.getByRole('button', { name: '回路档案', exact: false }).click()
  await page.getByRole('button', { name: '汐', exact: true }).click()
  await expect(page.getByRole('heading', { name: '汐', exact: true })).toBeVisible()
  await page.getByRole('button', { name: '事件记录' }).click()
  await expect(page.getByText('完成 1 次演奏后解锁。')).toBeVisible()
  await page.getByRole('button', { name: '事件记录' }).click()
  await capture(page, 'desktop-operator')
  await page.getByRole('button', { name: '设为主界面' }).click()
  await back(page)
  await page.getByRole('button', { name: '设置', exact: true }).click()
  await expect(page.getByRole('heading', { name: '节拍校准' })).toBeVisible()
  await page.getByRole('button', { name: '播放节拍' }).click()
  await expect(page.getByRole('button', { name: /跟拍/ })).toBeVisible()
  await page.getByRole('combobox', { name: '画质' }).selectOption('3')
  await page.getByRole('combobox', { name: '输出设备' }).selectOption('bluetooth')
  await capture(page, 'desktop-settings')
  await back(page)
  await page.getByRole('button', { name: '全球排名' }).click()
  if (process.env.TEST_DATABASE_URL) await expect(page.getByRole('status')).toHaveText('暂无已验证成绩')
  await capture(page, 'desktop-ranking')
  await back(page)
  await page.getByRole('button', { name: '谱面工坊' }).click()
  await page.getByRole('button', { name: '试听此段' }).click()
  await expect
    .poll(() => page.locator('audio').evaluate((node) => (node as HTMLAudioElement).paused))
    .toBe(false)
  const first = page.getByRole('button', { name: '轨道 1 第 1 拍', exact: true })
  await first.click()
  await expect(first).toHaveAttribute('aria-pressed', 'true')
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: '导出', exact: true }).click()
  expect((await download).suggestedFilename()).toBe('violet-0.json')
  await page.locator('input[type=file]').setInputFiles({
    name: 'rehearsal.json',
    mimeType: 'application/json',
    buffer: Buffer.from(
      JSON.stringify({
        beats: 8,
        tempo: [{ beat: 0, bpm: 168 }],
        notes: [{ beat: 2, lane: 0, kind: 'tap' }],
      })
    ),
  })
  await expect(page.getByText('已导入谱面')).toBeVisible()
  await capture(page, 'desktop-editor')
  await page.getByRole('button', { name: '测试谱面' }).click()
  await page.getByRole('button', { name: '启动演奏' }).click()
  await expect(page.getByRole('button', { name: 'Ⅱ 暂停' })).toBeVisible()
  await page.keyboard.press('d')
  await expect(page.getByRole('heading', { name: '演奏完成' })).toBeVisible({ timeout: 8000 })
  await capture(page, 'desktop-result')
  await back(page)
  await back(page)
  await page.getByRole('button', { name: '新手训练' }).click()
  await expect(page.getByText('FLICK', { exact: true })).toBeVisible()
  await capture(page, 'desktop-tutorial')
})

for (const [name, device, width, height] of [
  ['iPhone', devices['iPhone 13'], 844, 390],
  ['18x9', devices['Pixel 7'], 820, 410],
  ['Android', devices['Pixel 7'], 915, 412],
  ['iPad', devices['iPad (gen 7)'], 1080, 810],
  ['16x9', devices['iPhone SE'], 667, 375],
  ['20x9', devices['Pixel 7'], 960, 432],
] as const) {
  test(name + ' landscape layout and rotation', async ({ browser }) => {
    const context = await browser.newContext({ ...device, viewport: { width, height } })
    const page = await context.newPage()
    await open(page)
    if (name === 'iPhone') await capture(page, 'mobile-home')
    const viewport = await page.evaluate(() => ({
      scrollW: document.documentElement.scrollWidth,
      scrollH: document.documentElement.scrollHeight,
      w: innerWidth,
      h: innerHeight,
    }))
    expect(viewport.scrollW).toBeLessThanOrEqual(viewport.w)
    expect(viewport.scrollH).toBeLessThanOrEqual(viewport.h)
    await page.getByRole('button', { name: '开始演奏' }).click()
    await expect(page.getByRole('heading', { name: '曲库' })).toBeVisible()
    await page.getByRole('button', { name: '下一首' }).click()
    await expect(page.getByRole('heading', { name: 'AFTERGLOW' })).toBeVisible()
    await page.getByRole('button', { name: /EXPERT/ }).click()
    const launch = await page.getByRole('button', { name: '演奏', exact: false }).last().boundingBox()
    expect(launch).not.toBeNull()
    expect(launch!.y + launch!.height).toBeLessThan(height)
    if (name === 'iPhone') await capture(page, 'mobile-library')
    {
      await page.setViewportSize({ width: height, height: width })
      await expect(page.getByRole('heading', { name: '横握设备，接入回路' })).toBeVisible()
      if (name === 'iPhone') await capture(page, 'mobile-portrait')
      await page.setViewportSize({ width, height })
      await expect(page.getByRole('heading', { name: 'AFTERGLOW' })).toBeVisible()
    }
    await context.close()
  })
}

test('mobile real browser CDP touches, blur interruption and audio transport recovery', async ({
  browser,
}) => {
  const context = await browser.newContext({
    ...devices['iPhone 13'],
    viewport: { width: 844, height: 390 },
  })
  const page = await context.newPage()
  await open(page)
  await page.getByRole('button', { name: '新手训练' }).click()
  await page.getByRole('button', { name: '开始练习' }).click()
  await page.getByRole('button', { name: '启动演奏' }).click()
  await expect(page.getByRole('button', { name: 'Ⅱ 暂停' })).toBeVisible()
  const cdp = await context.newCDPSession(page)
  await page.evaluate(() => {
    const canvas = document.querySelector('canvas')!
    const seen = new Set<number>()
    canvas.addEventListener('pointerdown', (event) => {
      seen.add(event.pointerId)
      canvas.dataset.pointers = String(seen.size)
    })
  })
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [
      { x: 210, y: 320, id: 1 },
      { x: 353, y: 320, id: 2 },
      { x: 490, y: 320, id: 3 },
      { x: 623, y: 320, id: 4 },
    ],
  })
  await expect(page.locator('canvas[aria-label]')).toHaveAttribute('data-pointers', '4')
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await capture(page, 'mobile-game')
  await page.setViewportSize({ width: 390, height: 844 })
  await expect(page.getByRole('heading', { name: '横握设备，接入回路' })).toBeVisible()
  await expect(page.locator('.stage-overlay h2')).toHaveText('讯号已暂停')
  await page.setViewportSize({ width: 844, height: 390 })
  await expect(page.getByRole('heading', { name: '讯号已暂停' })).toBeVisible()
  await page.getByRole('button', { name: '继续游玩' }).click()
  await expect(page.getByRole('button', { name: 'Ⅱ 暂停' })).toBeVisible()
  await expect(page.getByRole('heading', { name: '演奏完成' })).toBeVisible({ timeout: 17000 })
  await capture(page, 'mobile-result')
  await context.close()
})

test('four simultaneous touch inputs register against actual Web Audio time', async ({ browser }) => {
  const context = await browser.newContext({
    ...devices['iPhone 13'],
    viewport: { width: 844, height: 390 },
  })
  const page = await context.newPage()
  await page.addInitScript(() => {
    const play = AudioBufferSourceNode.prototype.start
    AudioBufferSourceNode.prototype.start = function (
      ...args: Parameters<AudioBufferSourceNode['start']>
    ) {
      if ((this.buffer?.duration ?? 0) > 1) Object.assign(window, { testAudio: { context: this.context, start: args[0] ?? 0 } })
      play.apply(this, args)
    }
  })
  await open(page)
  await page.getByRole('button', { name: '谱面工坊' }).click()
  await page.locator('input[type=file]').setInputFiles({
    name: 'chord.json',
    mimeType: 'application/json',
    buffer: Buffer.from(
      JSON.stringify({
        beats: 16,
        tempo: [{ beat: 0, bpm: 120 }],
        notes: [0, 1, 2, 3].map((lane) => ({ beat: 12, lane, kind: 'tap' })),
      })
    ),
  })
  await page.getByRole('button', { name: '测试谱面' }).click()
  await page.getByRole('button', { name: '启动演奏' }).click()
  await expect(page.getByRole('button', { name: 'Ⅱ 暂停' })).toBeVisible()
  const client = await context.newCDPSession(page)
  const contact = page.waitForFunction(() => {
    const audio = (window as Window & { testAudio?: { context: BaseAudioContext; start: number } })
      .testAudio
    return Boolean(audio && audio.context.currentTime - audio.start >= 5.975)
  })
  await contact
  await client.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [
      { x: 210, y: 320, id: 1 },
      { x: 353, y: 320, id: 2 },
      { x: 490, y: 320, id: 3 },
      { x: 623, y: 320, id: 4 },
    ],
  })
  await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await expect(page.getByRole('heading', { name: '演奏完成' })).toBeVisible({ timeout: 6000 })
  await expect(page.getByText('4 最大连击', { exact: false })).toBeVisible()
  await expect(page.locator('.judgments div').filter({ hasText: 'MISS' }).locator('strong')).toHaveText(
    '0'
  )
  await context.close()
})

test('landscape notch and bottom gesture safe areas leave touch controls usable', async ({
  browser,
}) => {
  const context = await browser.newContext({
    ...devices['iPhone 13'],
    viewport: { width: 844, height: 390 },
  })
  const page = await context.newPage()
  try {
    const cdp = await context.newCDPSession(page)
    await cdp.send('Emulation.setSafeAreaInsetsOverride', {
      insets: {
        top: 8,
        bottom: 22,
        left: 47,
        right: 47,
        topMax: 8,
        bottomMax: 22,
        leftMax: 47,
        rightMax: 47,
      },
    })
    await open(page)
    const main = page.locator('main')
    await expect(main).toHaveCSS('padding-left', '47px')
    await expect(main).toHaveCSS('padding-bottom', '22px')
    const dock = await page.getByRole('navigation', { name: '游戏功能' }).boundingBox()
    expect(dock!.x).toBeGreaterThanOrEqual(47)
    expect(dock!.x + dock!.width).toBeLessThanOrEqual(797)
    expect(dock!.y + dock!.height).toBeLessThanOrEqual(368)
    await page.getByRole('button', { name: '新手训练' }).click()
    await page.getByRole('button', { name: '开始练习' }).click()
    await page.getByRole('button', { name: '启动演奏' }).click()
    const pause = await page.getByRole('button', { name: 'Ⅱ 暂停' }).boundingBox()
    expect(pause!.x).toBeGreaterThanOrEqual(47)
    expect(pause!.y).toBeGreaterThanOrEqual(8)
    await capture(page, 'mobile-safe-area')
  } finally {
    await context.close()
  }
})

test('touch hold, changing slide lane and directional flick use separate input states', async ({
  browser,
}) => {
  const context = await browser.newContext({
    ...devices['Pixel 7'],
    viewport: { width: 915, height: 412 },
  })
  const page = await context.newPage()
  try {
    await page.addInitScript(() => {
      const start = AudioBufferSourceNode.prototype.start
      AudioBufferSourceNode.prototype.start = function (
        ...args: Parameters<AudioBufferSourceNode['start']>
      ) {
        if ((this.buffer?.duration ?? 0) > 1) Object.assign(window, { gestureClock: { context: this.context, start: args[0] ?? 0 } })
        start.apply(this, args)
      }
    })
    await open(page)
    await page.getByRole('button', { name: '谱面工坊' }).click()
    await page.locator('input[type=file]').setInputFiles({
      name: 'gestures.json',
      mimeType: 'application/json',
      buffer: Buffer.from(
        JSON.stringify({
          beats: 14,
          tempo: [{ beat: 0, bpm: 120 }],
          notes: [
            { beat: 2, lane: 0, kind: 'hold', length: 2 },
            { beat: 6, lane: 1, kind: 'slide', length: 2, to: 2 },
            { beat: 10, lane: 3, kind: 'flick' },
          ],
        })
      ),
    })
    await page.getByRole('button', { name: '测试谱面' }).click()
    await page.getByRole('button', { name: '启动演奏' }).click()
    await expect(page.getByRole('button', { name: 'Ⅱ 暂停' })).toBeVisible()
    const cdp = await context.newCDPSession(page)
    const at = (time: number) =>
      page.waitForFunction((time) => {
        const sound = (
          window as Window & { gestureClock?: { context: BaseAudioContext; start: number } }
        ).gestureClock
        return Boolean(sound && sound.context.currentTime - sound.start >= time)
      }, time)
    const contact = (type: 'touchStart' | 'touchMove' | 'touchEnd', x = 0, y = 0) =>
      cdp.send('Input.dispatchTouchEvent', {
        type,
        touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 4 }],
      })
    await at(0.98)
    await contact('touchStart', 240, 280)
    await at(2.03)
    await contact('touchEnd')
    await at(2.98)
    await contact('touchStart', 380, 280)
    await at(3.6)
    await contact('touchMove', 532, 280)
    await at(4.03)
    await contact('touchEnd')
    await at(4.87)
    await contact('touchStart', 672, 280)
    await at(4.98)
    await contact('touchMove', 620, 280)
    await contact('touchEnd')
    await expect(page.getByRole('heading', { name: '演奏完成' })).toBeVisible({ timeout: 6000 })
    await expect(
      page.locator('.judgments div').filter({ hasText: 'MISS' }).locator('strong')
    ).toHaveText('0')
    await expect(page.getByText('3 最大连击', { exact: false })).toBeVisible()
  } finally {
    await context.close()
  }
})
