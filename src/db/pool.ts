import pg from 'pg';

// int8 (count, bigserial) como número
pg.types.setTypeParser(20, (v) => Number(v));

export function createPool(connectionString: string, max = 20): pg.Pool {
  const pool = new pg.Pool({ connectionString, max });
  // Un cliente inactivo puede recibir un error (reinicio de PG, DROP DATABASE WITH FORCE en pruebas).
  // Sin este manejador, Node lo trata como excepción no capturada y mata el proceso.
  pool.on('error', (e: any) => { if (e?.code !== '57P01') console.error('[pg pool] cliente inactivo falló:', e.message); });
  return pool;
}
