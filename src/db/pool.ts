import pg from 'pg';

// timestamptz -> Date (por defecto), numeric/bigint como números para métricas
pg.types.setTypeParser(20, (v) => Number(v)); // int8

export function createPool(connectionString: string, max = 20): pg.Pool {
  return new pg.Pool({ connectionString, max });
}
