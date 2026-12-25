import pg from 'pg';
const g = globalThis as { pool?: pg.Pool };
export const pool = (g.pool ??= new pg.Pool({ connectionString: process.env.DATABASE_URL }));
export const q = async (sql: string, args: unknown[] = []) => (await pool.query(sql, args)).rows;
