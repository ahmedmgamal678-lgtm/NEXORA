import pg from 'pg'; import fs from 'node:fs';
const c = new pg.Client({connectionString: process.env.DATABASE_URL}); await c.connect();
await c.query('create table if not exists migrations(name text primary key)');
for (const f of fs.readdirSync('db/migrations').sort()) {
  if ((await c.query('select 1 from migrations where name=$1',[f])).rowCount) continue;
  await c.query('begin'); await c.query(fs.readFileSync('db/migrations/'+f,'utf8'));
  await c.query('insert into migrations values($1)',[f]); await c.query('commit'); console.log('applied',f);
}
await c.end();
