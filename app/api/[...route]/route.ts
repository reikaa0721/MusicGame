import { createHash, randomUUID, timingSafeEqual } from 'node:crypto'
import { put } from '@vercel/blob'
import { NextResponse, NextRequest } from 'next/server'
import { z } from 'zod'
import { beatTime, chartFor, parseChart, type Chart } from '../../../lib/chart'
import { tracks, type Track } from '../../../lib/catalog'
import { blobDatabaseEnabled, inBlobDatabase } from '../../../lib/blob-db'
import { earned } from '../../../lib/profile'
import { replayChart, replaySchema } from '../../../lib/replay'
import {
  ApiError,
  audience,
  databaseMode,
  db,
  establish,
  logout,
  passwordHash,
  passwordMatches,
  profileFor,
  throttle,
  transaction,
} from '../../../lib/server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 25
export const preferredRegion = 'iad1'
const nickname = z
  .string()
  .trim()
  .min(1)
  .max(20)
  .regex(/^[\p{L}\p{N} _·-]+$/u)
const credentials = z.object({
  email: z
    .email()
    .max(254)
    .transform((email) => email.toLowerCase()),
  password: z.string().min(10).max(128),
})
const selection = z.object({
  track: z.string().refine((value) => tracks.some((item) => item.id === value)),
  difficulty: z.coerce.number().int().min(0).max(2),
})
type Selection = z.infer<typeof selection>
type Context = { params: Promise<{ route: string[] }> }
function json(value: unknown, status = 200) {
  return NextResponse.json(value, { status, headers: { 'cache-control': 'no-store' } })
}
async function body(request: NextRequest) {
  if (!request.headers.get('content-type')?.startsWith('application/json'))
    throw new ApiError(415, '请求必须使用 JSON')
  const reader = request.body?.getReader()
  if (!reader) throw new ApiError(400, '请求体为空')
  const decoder = new TextDecoder()
  let value = ''
  let size = 0
  try {
    for (;;) {
      const chunk = await reader.read()
      if (chunk.done) break
      size += chunk.value.byteLength
      if (size > 1_200_000) {
        await reader.cancel()
        throw new ApiError(413, '请求体过大')
      }
      value += decoder.decode(chunk.value, { stream: true })
    }
    return JSON.parse(value + decoder.decode()) as unknown
  } catch (error) {
    if (error instanceof ApiError) throw error
    throw new ApiError(400, 'JSON 格式无效')
  }
}
async function currentChart({ track, difficulty }: Selection): Promise<Chart> {
  const base = chartFor(tracks.find((item) => item.id === track)!, difficulty)
  if (!databaseMode()) return base
  const result = await db().query('SELECT content FROM charts WHERE track=$1 AND difficulty=$2', [
    track,
    difficulty,
  ])
  return result.rows[0]?.content ?? base
}
function chartVersion(chart: Chart) {
  return createHash('sha256')
    .update(JSON.stringify(parseChart(chart)))
    .digest('hex')
}

async function curatedTracks(): Promise<Track[]> {
  if (!databaseMode()) return tracks
  const entries = (await db().query('SELECT track,name,title,genre,visible FROM track_catalog')).rows
  return tracks.map((track) => {
    const metadata = entries.find((entry) => entry.track === track.id)
    return metadata
      ? {
          ...track,
          name: metadata.name,
          title: metadata.title,
          genre: metadata.genre,
          visible: metadata.visible,
        }
      : track
  })
}
async function dispatch(request: NextRequest, context: Context) {
  const route = (await context.params).route.join('/')
  const method = request.method
  const params = Object.fromEntries(request.nextUrl.searchParams)
  if (method === 'GET') {
    if (route === 'health') {
      if (!databaseMode()) return json({ app: 'starwave', database: 'unconfigured' })
      await db().query('SELECT 1')
      return json({ app: 'starwave', database: 'ready', mode: databaseMode() })
    }
    if (route === 'me') {
      const id = await audience(request)
      return json({ profile: id ? await profileFor(id) : null })
    }
    if (route === 'charts') {
      if (params.bundle === '1') {
        const { track } = selection.parse({ ...params, difficulty: 0 })
        const song = tracks.find((item) => item.id === track)!
        const charts = [0, 1, 2].map((level) => chartFor(song, level))
        if (databaseMode()) {
          const rows = (
            await db().query('SELECT difficulty,content FROM charts WHERE track=$1', [track])
          ).rows
          for (const row of rows) charts[row.difficulty] = row.content
        }
        return json({ charts })
      }
      return json({ chart: await currentChart(selection.parse(params)) })
    }
    if (route === 'catalog') return json({ tracks: await curatedTracks() })
    if (route === 'board') {
      const { track, difficulty } = selection.parse(params)
      await throttle(request, 'board', 90)
      const currentVersion = chartVersion(await currentChart({ track, difficulty }))
      const version = params.version === undefined ? currentVersion :
        z.union([z.string().regex(/^[0-9a-f]{64}$/), z.literal('legacy')]).parse(params.version)
      const archives = await db().query(
        'SELECT DISTINCT chart_version FROM scores WHERE track=$1 AND difficulty=$2 AND score>0 AND chart_version<>$3 ORDER BY chart_version',
        [track, difficulty, currentVersion]
      )
      const result = await db().query(
        `SELECT p.name,s.score,s.result->>'rank' AS rank FROM scores s JOIN players p ON p.id=s.player
         WHERE s.track=$1 AND s.difficulty=$2 AND s.chart_version=$3 AND s.score>0 ORDER BY s.score DESC,s.achieved_at ASC LIMIT 50`,
        [track, difficulty, version === 'legacy' ? '' : version]
      )
      return json({ entries: result.rows, currentVersion, archives: archives.rows.map(row => row.chart_version || 'legacy') })
    }
    throw new ApiError(404, '接口不存在')
  }
  if (!['POST', 'PATCH', 'DELETE'].includes(method)) throw new ApiError(405, '请求方法无效')
  const origin = request.headers.get('origin')
  if (
    origin &&
    origin !== request.nextUrl.origin &&
    new URL(origin).host !== request.headers.get('host')
  )
    throw new ApiError(403, '请求来源无效')
  if (method === 'POST' && (route === 'register' || route === 'login')) {
    await throttle(request, 'auth', 12)
    const data = await body(request)
    const { email, password } = credentials.parse(data)
    if (route === 'register') {
      const { name } = z.object({ name: nickname }).parse(data)
      const id = randomUUID()
      const inserted = await db().query(
        'INSERT INTO players(id,email,name,password) VALUES($1,$2,$3,$4) ON CONFLICT(email) DO NOTHING RETURNING id',
        [id, email, name, await passwordHash(password)]
      )
      if (!inserted.rowCount) throw new ApiError(409, '邮箱已注册')
      return establish(id, request.nextUrl.protocol === 'https:')
    }
    const found = (await db().query('SELECT id,password FROM players WHERE email=$1', [email])).rows[0]
    if (!(await passwordMatches(password, found?.password))) throw new ApiError(401, '邮箱或密码错误')
    return establish(found.id, request.nextUrl.protocol === 'https:')
  }
  if (method === 'POST' && route === 'logout') return logout(request)
  const player = (await audience(request, true))!
  await throttle(request, route, route === 'runs' ? 12 : 36, player)
  if (method === 'DELETE' && route === 'me') {
    const { password } = z.object({ password: z.string().min(10).max(128) }).parse(await body(request))
    const existing = (await db().query('SELECT password FROM players WHERE id=$1', [player])).rows[0]
    if (!(await passwordMatches(password, existing?.password))) throw new ApiError(401, '密码错误')
    await db().query('DELETE FROM players WHERE id=$1', [player])
    return logout(request)
  }
  if (method === 'POST' && route === 'admin/activate') {
    const configured = process.env.STARWAVE_ADMIN_SETUP_KEY
    const administrator = process.env.STARWAVE_ADMIN_EMAIL?.toLowerCase()
    if (!configured || configured.length < 32 || !administrator)
      throw new ApiError(404, '尚未配置管理员授权')
    const { key } = z.object({ key: z.string().min(32).max(256) }).parse(await body(request))
    const { email } = (await db().query('SELECT email FROM players WHERE id=$1', [player])).rows[0]
    const hash = (value: string) => createHash('sha256').update(value).digest()
    if (email !== administrator || !timingSafeEqual(hash(key), hash(configured)))
      throw new ApiError(403, '管理员授权失败')
    await db().query("UPDATE players SET role='admin' WHERE id=$1", [player])
    return json({ profile: await profileFor(player) })
  }
  if (method === 'PATCH' && route === 'profile') {
    const { name } = z.object({ name: nickname }).parse(await body(request))
    await db().query('UPDATE players SET name=$1 WHERE id=$2', [name, player])
    return json({ profile: await profileFor(player) })
  }
  if (method === 'POST' && route === 'runs') {
    const selected = selection.parse(await body(request))
    const chart = await currentChart(selected)
    const ticket = randomUUID()
    await db().query('INSERT INTO runs(id,player,track,difficulty,chart) VALUES($1,$2,$3,$4,$5)', [
      ticket,
      player,
      selected.track,
      selected.difficulty,
      JSON.stringify(chart),
    ])
    if (Math.random() < 0.04)
      await db().query("DELETE FROM runs WHERE started_at<now()-interval '8 days'")
    return json({ ticket, chart }, 201)
  }
  if (method === 'POST' && route === 'scores') {
    const payload = replaySchema.parse(await body(request))
    return transaction(async (client) => {
      const run = (
        await client.query(
          'SELECT *,extract(epoch from now()-started_at)::float AS elapsed FROM runs WHERE id=$1 AND player=$2 FOR UPDATE',
          [payload.ticket, player]
        )
      ).rows[0]
      if (!run) throw new ApiError(404, '演奏凭证已失效')
      if (run.consumed_at) {
        const receipt = (
          await client.query('SELECT result FROM score_receipts WHERE run=$1', [payload.ticket])
        ).rows[0]
        return json({ result: receipt.result, profile: await profileFor(player, client) })
      }
      let result
      let version: string
      try {
        const chart = parseChart(run.chart)
        result = replayChart(chart, payload, run.elapsed)
        version = chartVersion(chart)
      } catch (error) {
        throw new ApiError(422, (error as Error).message)
      }
      await client.query('UPDATE runs SET consumed_at=now() WHERE id=$1', [payload.ticket])
      await client.query('INSERT INTO score_receipts VALUES($1,$2)', [
        payload.ticket,
        JSON.stringify(result),
      ])
      await client.query(
        `INSERT INTO scores(player,track,difficulty,result,score,chart_version) VALUES($1,$2,$3,$4,$5,$6)
        ON CONFLICT(player,track,difficulty,chart_version) DO UPDATE SET result=excluded.result,score=excluded.score,achieved_at=now() WHERE excluded.score>scores.score`,
        [player, run.track, run.difficulty, JSON.stringify(result), result.score, version]
      )
      const playerRow = (
        await client.query('SELECT plays,achievements FROM players WHERE id=$1 FOR UPDATE', [player])
      ).rows[0]
      const badges = [
        ...new Set([
          ...playerRow.achievements,
          ...earned(playerRow.plays + 1, result.combo, result.accuracy),
        ]),
      ]
      await client.query('UPDATE players SET plays=plays+1,xp=xp+$2,achievements=$3 WHERE id=$1', [
        player,
        10 + Math.round(result.accuracy * 90),
        badges,
      ])
      return json({ result, profile: await profileFor(player, client) }, 201)
    })
  }
  if (method === 'PATCH' && route === 'catalog') {
    if ((await profileFor(player)).role !== 'admin') throw new ApiError(403, '只有管理员可以编辑曲库')
    const data = z
      .object({
        track: z.string().refine((id) => tracks.some((track) => track.id === id)),
        name: z.string().trim().min(1).max(30),
        title: z.string().trim().min(1).max(30),
        genre: z.string().trim().min(1).max(26),
        visible: z.boolean(),
      })
      .parse(await body(request))
    // The entry track stays visible as the initial selection and training audio.
    if (data.track === tracks[0].id && !data.visible) throw new ApiError(400, '入门曲目须保留在曲库中')
    await db().query(
      `INSERT INTO track_catalog(track,name,title,genre,visible) VALUES($1,$2,$3,$4,$5)
      ON CONFLICT(track) DO UPDATE SET name=excluded.name,title=excluded.title,
      genre=excluded.genre,visible=excluded.visible,updated_at=now()`,
      [data.track, data.name, data.title, data.genre, data.visible]
    )
    return json({ tracks: await curatedTracks() })
  }
  if (method === 'DELETE' && route === 'charts') {
    if ((await profileFor(player)).role !== 'admin')
      throw new ApiError(403, '只有管理员可以恢复正式谱面')
    const { track, difficulty } = selection.parse(await body(request))
    await db().query('DELETE FROM charts WHERE track=$1 AND difficulty=$2', [track, difficulty])
    return json({ chart: await currentChart({ track, difficulty }) })
  }
  if (method === 'POST' && route === 'charts') {
    if ((await profileFor(player)).role !== 'admin')
      throw new ApiError(403, '只有管理员可以发布正式谱面')
    const data = z
      .object({ chart: z.unknown() })
      .passthrough()
      .parse(await body(request))
    const { track, difficulty } = selection.parse(data)
    let chart
    try {
      chart = parseChart(data.chart)
    } catch (error) {
      throw new ApiError(400, (error as Error).message)
    }
    const original = tracks.find((item) => item.id === track)!
    if (Math.abs(beatTime(chart.tempo, chart.beats) - (original.beats * 60) / original.bpm) > 0.25)
      throw new ApiError(400, '正式谱面长度必须与原曲一致')
    const serialized = JSON.stringify(chart)
    let archivePath = null
    if (process.env.BLOB_READ_WRITE_TOKEN) {
      const version = createHash('sha256').update(serialized).digest('hex')
      const blob = await put(`charts/${track}/${difficulty}/${version}.json`, serialized, {
        access: 'private',
        contentType: 'application/json',
        allowOverwrite: true,
      })
      archivePath = blob.pathname
    }
    await db().query(
      `INSERT INTO charts(track,difficulty,content,archive_path) VALUES($1,$2,$3,$4)
      ON CONFLICT(track,difficulty) DO UPDATE SET content=excluded.content,archive_path=excluded.archive_path,updated_at=now()`,
      [track, difficulty, serialized, archivePath]
    )
    return json({ chart })
  }
  throw new ApiError(404, '接口不存在')
}
async function respond(request: NextRequest, context: Context) {
  try {
    return await dispatch(request, context)
  } catch (error) {
    if (error instanceof ApiError) return json({ error: error.message }, error.status)
    if (error instanceof z.ZodError) return json({ error: '提交参数无效' }, 400)
    console.error('Starwave API:', error instanceof Error ? error.name : 'unknown')
    return json({ error: '云服务暂不可用' }, 503)
  }
}
async function handle(request: NextRequest, context: Context) {
  const route = (await context.params).route.join('/')
  if (!blobDatabaseEnabled() || (route === 'me' && !request.cookies.has('starwave_session')))
    return respond(request, context)
  try {
    return await inBlobDatabase(() => respond(new NextRequest(request.clone()), context))
  } catch (error) {
    console.error('Starwave database:', error instanceof Error ? error.name : 'unknown')
    return json({ error: '云服务暂不可用' }, 503)
  }
}
export { handle as GET, handle as POST, handle as PATCH, handle as DELETE }
