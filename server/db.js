import pg from 'pg';

pg.types.setTypeParser(20, Number);          // bigint → number (all of ours fit)
pg.types.setTypeParser(1082, (v) => v);      // date stays 'YYYY-MM-DD'

export function createDb(databaseUrl, { max = 20 } = {}) {
  const pool = new pg.Pool({ connectionString: databaseUrl, max });
  pool.on('error', (err) => console.error('database connection dropped:', err.message));
  const wrap = (q) => ({
    query: (text, params) => q.query(text, params),
    many: async (text, params) => (await q.query(text, params)).rows,
    one: async (text, params) => (await q.query(text, params)).rows[0] ?? null,
  });
  return {
    ...wrap(pool),
    /** Run fn inside one transaction; any throw rolls it all back. */
    async tx(fn) {
      const client = await pool.connect();
      let broken;                                        // the pool only listens to connections nobody is using
      const onError = (err) => { broken = err; console.error('database connection dropped:', err.message); };
      client.on('error', onError);
      try {
        await client.query('begin');
        const out = await fn(wrap(client));
        await client.query('commit');
        return out;
      } catch (err) {
        await client.query('rollback').catch((e) => { broken ??= e; });
        throw err;
      } finally {
        client.off('error', onError);
        client.release(broken);                          // a broken connection is thrown away, not reused
      }
    },
    close: () => pool.end(),
  };
}
