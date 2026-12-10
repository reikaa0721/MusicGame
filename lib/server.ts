import {randomBytes,scrypt as scryptCallback,timingSafeEqual,createHash} from 'node:crypto'
import {promisify} from 'node:util'
import {Pool,type PoolClient} from 'pg'
import {NextResponse,type NextRequest} from 'next/server'
import type {Profile} from './profile'

const secretHash=promisify(scryptCallback)
const COOKIE='starwave_session'
const TTL=60*60*24*30
let pool:Pool|undefined
export class ApiError extends Error {constructor(readonly status:number,message:string){super(message)}}
export function db() {
  if (!process.env.DATABASE_URL) throw new ApiError(503,'云服务尚未连接数据库')
  pool??=new Pool({connectionString:process.env.DATABASE_URL,max:3,connectionTimeoutMillis:5000,statement_timeout:7000,idleTimeoutMillis:10000})
  return pool
}
export async function transaction<T>(work:(client:PoolClient)=>Promise<T>) {
  const client=await db().connect()
  try {await client.query('BEGIN');const result=await work(client);await client.query('COMMIT');return result}
  catch(error){await client.query('ROLLBACK');throw error}
  finally{client.release()}
}
function digest(value:string){return createHash('sha256').update(value).digest('hex')}
export async function passwordHash(password:string,salt=randomBytes(16).toString('hex')) {
  const key=await secretHash(password,salt,64) as Buffer
  return salt+':'+key.toString('hex')
}
export async function passwordMatches(password:string,saved?:string) {
  const fallback='0'.repeat(32)+':'+ '0'.repeat(128)
  const target=saved??fallback
  const actual=await passwordHash(password,target.split(':')[0])
  return Boolean(saved)&&timingSafeEqual(Buffer.from(actual),Buffer.from(target))
}
export async function audience(request:NextRequest,required=false) {
  const token=request.cookies.get(COOKIE)?.value
  if (token&&/^[a-f0-9]{64}$/.test(token)) {
    const result=await db().query('SELECT player FROM sessions WHERE token=$1 AND expires_at>now()',[digest(token)])
    if (result.rows[0]) return result.rows[0].player as string
  }
  if(required)throw new ApiError(401,'请先登录')
  return null
}
export async function profileFor(id:string,connection:Pick<Pool,'query'>|Pick<PoolClient,'query'>=db()):Promise<Profile> {
  const result=await connection.query('SELECT id,name,role,xp,plays,achievements FROM players WHERE id=$1',[id])
  const records=await connection.query('SELECT track,difficulty,result FROM scores WHERE player=$1',[id])
  if (!result.rows[0]) throw new ApiError(401,'账号已失效')
  return {...result.rows[0],records:Object.fromEntries(records.rows.map(row=>[row.track+':'+row.difficulty,row.result]))} as Profile
}
export async function establish(id:string,https:boolean) {
  const token=randomBytes(32).toString('hex')
  await db().query("INSERT INTO sessions(token,player,expires_at) VALUES($1,$2,now()+interval '30 days')",[digest(token),id])
  const response=NextResponse.json({profile:await profileFor(id)})
  response.cookies.set(COOKIE,token,{httpOnly:true,secure:https,sameSite:'lax',path:'/',maxAge:TTL})
  return response
}
export async function logout(request:NextRequest) {
  const value=request.cookies.get(COOKIE)?.value
  if (value) await db().query('DELETE FROM sessions WHERE token=$1',[digest(value)])
  const response=NextResponse.json({ok:true})
  response.cookies.delete(COOKIE)
  return response
}
export async function throttle(request:NextRequest,bucket:string,limit:number,id?:string) {
  const ip=request.headers.get('x-vercel-forwarded-for') ?? request.headers.get('x-real-ip') ?? 'local'
  const key=digest(bucket+':'+(id??ip))
  const window=Math.floor(Date.now()/60000)
  const result=await db().query('INSERT INTO throttle(key,minute_slot,hits) VALUES($1,$2,1) ON CONFLICT(key,minute_slot) DO UPDATE SET hits=throttle.hits+1 RETURNING hits',[key,window])
  if (result.rows[0].hits>limit) throw new ApiError(429,'请求过于频繁，请稍后再试')
  if (Math.random()<.015) void db().query('DELETE FROM throttle WHERE minute_slot<$1',[window-90]).catch(()=>{})
}
