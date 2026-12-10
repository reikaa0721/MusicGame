import {AsyncLocalStorage} from 'node:async_hooks'
import {readFile,readdir} from 'node:fs/promises'
import {join} from 'node:path'
import {gzipSync,gunzipSync} from 'node:zlib'
import {BlobPreconditionFailedError,get,put} from '@vercel/blob'
import type {PGlite} from '@electric-sql/pglite'

const pathname='database/starwave-state-v1.json.gz'
const tables=['players','sessions','charts','runs','scores','score_receipts','throttle','track_catalog'] as const
const maxBytes=2*1024*1024
type Snapshot=Partial<Record<typeof tables[number],unknown[]>>
type State={sql:PGlite;dirty:boolean;etag?:string}
let cached:State|undefined
let schema:Promise<string[]>|undefined
let tail=Promise.resolve()
const context=new AsyncLocalStorage<State>()

export function blobDatabaseEnabled() {
  return !process.env.DATABASE_URL && process.env.STARWAVE_BLOB_DATABASE==='1' && Boolean(process.env.BLOB_READ_WRITE_TOKEN)
}
export function blobDatabase() {return context.getStore()}

async function readSchema() {
  const folder=join(process.cwd(),'db')
  const files=(await readdir(folder)).filter(name=>name.endsWith('.sql')).sort()
  return Promise.all(files.map(file=>readFile(join(folder,file),'utf8')))
}
async function load(etag?:string) {
  const response=await get(pathname,{access:'private',useCache:false,ifNoneMatch:etag,abortSignal:AbortSignal.timeout(6500)})
  if(response?.statusCode===304||(!response&&cached&&!cached.etag))return
  const {PGlite}=await import('@electric-sql/pglite')
  if(cached)await cached.sql.close()
  cached=undefined
  const sql=await PGlite.create()
  try {
    schema??=readSchema()
    for(const statement of await schema)await sql.exec(statement)
    const newEtag=response?.blob.etag
    if(response?.statusCode===200) {
      const chunks:Uint8Array[]=[]
      const stream=response.stream.getReader()
      let length=0
      try {
        for(;;) {
          const chunk=await stream.read()
          if(chunk.done)break
          length+=chunk.value.byteLength
          if(length>maxBytes)throw new Error('Snapshot exceeds download limit')
          chunks.push(chunk.value)
        }
      } finally {stream.releaseLock()}
      const payload=Buffer.concat(chunks,length)
      const snapshot=JSON.parse(gunzipSync(payload,{maxOutputLength:12*1024*1024}).toString()) as Snapshot
      await sql.transaction(async transaction=>{
        for(const table of tables) {
          const rows=snapshot[table]
          if(rows?.length)await transaction.query(`INSERT INTO ${table} SELECT * FROM jsonb_populate_recordset(NULL::${table},$1)`,[JSON.stringify(rows)])
        }
      })
    }
    cached={sql,etag:newEtag,dirty:false}
  } catch(error){
    await sql.close()
    if(error instanceof TypeError)console.error('Starwave database snapshot restore type error',error.message.slice(0,150))
    throw error
  }
}

async function save(state:State) {
  const projected=tables.map(table=>`'${table}',(SELECT coalesce(jsonb_agg(to_jsonb(r)),'[]'::jsonb) FROM ${table} r)`).join(',')
  const result=await state.sql.query<{data:Snapshot}>(`SELECT jsonb_build_object(${projected}) AS data`)
  const encoded=JSON.stringify(result.rows[0].data)
  if(Buffer.byteLength(encoded)>12*1024*1024)throw new Error('Database snapshot uncompressed quota exceeded')
  const payload=gzipSync(encoded,{level:4})
  if(payload.byteLength>maxBytes)throw new Error('Database snapshot compressed quota exceeded')
  const stored=await put(pathname,payload,{
    access:'private',contentType:'application/gzip',ifMatch:state.etag,allowOverwrite:Boolean(state.etag),cacheControlMaxAge:0,abortSignal:AbortSignal.timeout(6500),
  })
  state.etag=stored.etag
  state.dirty=false
}

export async function inBlobDatabase<T>(work:()=>Promise<T>) {
  const predecessor=tail
  let unlock!:()=>void
  tail=new Promise<void>(resolve=>{unlock=resolve})
  await predecessor
  try {
    for(let attempt=0;attempt<3;attempt++) {
      const etag=cached?.etag
      await load(etag)
      const state=cached!
      try {
        const value=await context.run(state,work)
        if(state.dirty)await save(state)
        return value
      } catch(error) {
        await state.sql.close()
        cached=undefined
        const firstWriteRace=!etag&&error instanceof Error&&/already exists/i.test(error.message)
        if(!(error instanceof BlobPreconditionFailedError)&&!firstWriteRace)throw error
      }
    }
    throw new Error('Persistent snapshot changed during repeated commits')
  } finally {unlock()}
}
