import {randomUUID} from 'node:crypto'
import pg from 'pg'
import {test,expect} from '@playwright/test'
import {chartFor,timeChart} from '../../lib/chart'
import {tracks} from '../../lib/catalog'

test('PostgreSQL integration: account, session, anti-cheat, idempotent score and leaderboard',async({request})=>{
  test.skip(!process.env.TEST_DATABASE_URL,'Requires isolated PostgreSQL test database')
  const pool=new pg.Pool({connectionString:process.env.TEST_DATABASE_URL})
  const email='pilot-'+randomUUID()+'@example.com'
  try {
    const bad=await request.post('/api/register',{data:{email:'invalid',password:'hi',name:'bad'}})
    expect(bad.status()).toBe(400)
    const cross=await request.post('/api/register',{headers:{origin:'https://elsewhere.example'},data:{}})
    expect(cross.status()).toBe(403)
    const registered=await request.post('/api/register',{data:{email,password:'phase-lock-29',name:'Test Pilot'}})
    expect(registered.status()).toBe(200)
    expect(registered.headers()['set-cookie']).toContain('HttpOnly')
    const profile=(await registered.json()).profile
    expect(profile.xp).toBe(0)
    const session=await request.get('/api/me')
    expect((await session.json()).profile.id).toBe(profile.id)
    const selected={track:'violet',difficulty:0}
    const chart=chartFor(tracks[0],0)
    expect((await request.post('/api/charts',{data:{...selected,chart}})).status()).toBe(403)
    const run=await request.post('/api/runs',{data:selected})
    expect(run.status()).toBe(201)
    const {ticket}=await run.json()
    const note=timeChart(chart)[0]
    const score={ticket,offset:0,actions:[{t:note.time,lane:note.lane,id:11,input:'down'},{t:note.time+.02,lane:note.lane,id:11,input:'up'}]}
    expect((await request.post('/api/scores',{data:{...score,score:1000000}})).status()).toBe(400)
    expect((await request.post('/api/scores',{data:score})).status()).toBe(422)
    // Advance a database fixture rather than waiting through the full song.
    await pool.query("UPDATE runs SET started_at=now()-interval '2 minutes' WHERE id=$1",[ticket])
    const submissions=await Promise.all([request.post('/api/scores',{data:score}),request.post('/api/scores',{data:score})])
    expect(submissions.map(item=>item.status()).sort()).toEqual([200,201])
    const persisted=(await submissions[0].json()).profile
    expect(persisted.plays).toBe(1)
    expect(persisted.xp).toBeGreaterThan(0)
    expect(persisted.achievements).toContain('first')
    expect(persisted.records['violet:0'].score).toBeGreaterThan(0)
    const leaderboard=await request.get('/api/board?track=violet&difficulty=0')
    expect((await leaderboard.json()).entries).toContainEqual({name:'Test Pilot',score:persisted.records['violet:0'].score,rank:'D'})
    const renamed=await request.patch('/api/profile',{data:{name:'Orbit Pilot'}})
    expect((await renamed.json()).profile.name).toBe('Orbit Pilot')
    await request.post('/api/logout',{data:{}})
    expect((await (await request.get('/api/me')).json()).profile).toBeNull()
    expect((await request.post('/api/login',{data:{email,password:'wrong-password'}})).status()).toBe(401)
    const login=await request.post('/api/login',{data:{email,password:'phase-lock-29'}})
    expect((await login.json()).profile.records['violet:0']).toBeDefined()
  } finally {
    await pool.query('DELETE FROM players WHERE email=$1',[email])
    await pool.end()
  }
})
