import { randomUUID } from 'node:crypto'
import { test, expect, devices } from '@playwright/test'

test('production: mobile registration, full song, durable cloud record and sign-in', async ({
  browser,
}) => {
  test.skip(process.env.RUN_LIVE !== '1', 'Opt-in production test with a disposable account')
  test.setTimeout(165000)
  const context = await browser.newContext({
    ...devices['iPhone 13'],
    viewport: { width: 844, height: 390 },
  })
  const page = await context.newPage()
  const email = 'live-' + randomUUID() + '@example.com'
  const password = randomUUID() + '-QA'
  const name = 'Live QA ' + randomUUID().slice(0, 6)
  async function request(path: string, method = 'GET', body?: unknown) {
    return page.evaluate(
      async ({ path, method, body }) => {
        const response = await fetch(path, {
          method,
          ...(body === undefined
            ? {}
            : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
        })
        return { ok: response.ok, data: await response.json() }
      },
      { path, method, body }
    )
  }
  let registered = false
  try {
    await page.goto('/')
    expect((await request('/api/health')).data.database).toBe('ready')
    await page.getByRole('button', { name: '进入回路' }).click()
    await page.getByRole('button', { name: '游客档案' }).click()
    await page.getByRole('button', { name: '注册', exact: true }).click()
    await page.getByLabel('公开昵称').fill(name)
    await page.getByLabel('电子邮箱').fill(email)
    await page.getByLabel('密码', { exact: true }).fill(password)
    await page.getByRole('button', { name: '建立账号' }).click()
    await expect(page.getByText('云存档已连接')).toBeVisible({ timeout: 20000 })
    registered = true
    await page.getByRole('button', { name: '返回', exact: true }).click()
    await page.getByRole('button', { name: '开始演奏' }).click()
    await page.getByRole('tab', { name: 'IGNITION', exact: true }).click()
    await page.getByRole('button', { name: /^演奏/ }).click()
    await page.getByRole('button', { name: '启动演奏' }).click()
    await expect(page.getByRole('button', { name: 'Ⅱ 暂停' })).toBeVisible()
    await expect(page.getByRole('heading', { name: '演奏完成' })).toBeVisible({ timeout: 100000 })
    await expect(page.getByText('成绩已验证并同步')).toBeVisible({ timeout: 20000 })
    const persisted = (await request('/api/me')).data.profile
    expect(persisted.plays).toBe(1)
    expect(persisted.records['ignition:0'].score).toBe(0)
    expect(persisted.achievements).toContain('first')
    const leaderboard = await request('/api/board?track=ignition&difficulty=0')
    expect(leaderboard.ok).toBe(true)
    expect(
      leaderboard.data.entries.find((entry: { name: string }) => entry.name === name)
    ).toBeUndefined()
    expect((await request('/api/logout', 'POST', {})).ok).toBe(true)
    const reauth = await request('/api/login', 'POST', { email, password })
    expect(reauth.data.profile.records['ignition:0']).toEqual(persisted.records['ignition:0'])
  } finally {
    try {
      if (registered) {
        const session = await request('/api/me')
        if (!session.data.profile) await request('/api/login', 'POST', { email, password })
        expect((await request('/api/me', 'DELETE', { password })).ok).toBe(true)
      }
    } finally {
      await context.close()
    }
  }
})
