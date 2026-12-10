import pg from 'pg'
import {readFile,readdir} from 'node:fs/promises'
if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required')
const pool = new pg.Pool({connectionString:process.env.DATABASE_URL})
const client=await pool.connect()
try {
  await client.query('BEGIN')
  await client.query("SELECT pg_advisory_xact_lock(48518362)")
  await client.query('CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz DEFAULT now())')
  for (const file of (await readdir('db')).filter(file=>file.endsWith('.sql')).sort()) {
    const previous=await client.query('SELECT 1 FROM schema_migrations WHERE name=$1',[file])
    if (previous.rowCount) continue
    await client.query(await readFile('db/'+file,'utf8'))
    await client.query('INSERT INTO schema_migrations(name) VALUES($1)',[file])
    console.log('Applied',file)
  }
  await client.query('COMMIT')
} catch(error) {
  await client.query('ROLLBACK')
  throw error
} finally {client.release();await pool.end()}
