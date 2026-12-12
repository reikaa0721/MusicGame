import { randomUUID } from 'node:crypto'
import { test, expect, devices } from '@playwright/test'

test('an offline full-song run with a reserved ticket syncs after reconnection', async ({ browser }) => {
  test.skip(process.env.RUN_OFFLINE_SYNC !== '1', 'Opt-in full-length offline cloud test')
  test.setTimeout(145000)
  const context = await browser.newContext({
    ...devices['Pixel 7'],
    viewport: { width: 915, height: 412 },
  })
  const page = await context.newPage()
  const email = 'offline-' + randomUUID() + '@example.com'
  const password = randomUUID() + '-QA'
  async function request(path: string, method = 'GET', body?: unknown) {
    return page.evaluate(
      async ({ path, method, body }) => {
        const result = await fetch(path, {
          method,
          ...(body === undefined
            ? {}
            : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
        })
        return { ok: result.ok, data: await result.json() }
      },
      { path, method, body }
    )
  }
  let signedIn = false
  try {
    await page.goto('/')
    await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller))
    const registration = await request('/api/register', 'POST', { email, password, name: 'Offline QA' })
    expect(registration.ok).toBe(true)
    signedIn = true
    await page.reload()
    await page.getByRole('button', { name: '进入回路' }).click()
    await expect(page.getByRole('button', { name: /Offline QA/ })).toBeVisible({ timeout: 20000 })
    await page.getByRole('button', { name: '开始演奏' }).click()
    await page.getByRole('tab', { name: 'IGNITION', exact: true }).click()
    await page.getByRole('button', { name: /离线/ }).click()
    await expect(page.getByText(/本难度保留一次可同步演奏/)).toBeVisible({ timeout: 20000 })
    await context.setOffline(true)
    await page.reload()
    await page.getByRole('button', { name: '进入回路' }).click()
    await page.getByRole('button', { name: '开始演奏' }).click()
    await page.getByRole('tab', { name: 'IGNITION', exact: true }).click()
    await page.getByRole('button', { name: /^演奏/ }).click()
    await page.getByRole('button', { name: '启动演奏' }).click()
    await expect(page.getByRole('heading', { name: '演奏完成' })).toBeVisible({ timeout: 100000 })
    await expect(page.getByText('成绩已加入同步队列')).toBeVisible()
    await context.setOffline(false)
    await expect
      .poll(async () => (await request('/api/me')).data.profile?.plays, { timeout: 14000 })
      .toBe(1)
    await context.setOffline(true)
    const reconnected = page.waitForResponse(response => response.url().endsWith('/api/me'))
    await context.setOffline(false)
    await reconnected
    expect((await request('/api/me')).data.profile.plays).toBe(1)
    expect((await request('/api/me')).data.profile.records['ignition:0'].score).toBe(0)
    expect(
      await page.evaluate(() => JSON.parse(localStorage.getItem('starwave-pending') ?? '[]'))
    ).toEqual([])
  } finally {
    await context.setOffline(false)
    if (signedIn) await request('/api/me', 'DELETE', { password })
    await context.close()
  }
})
