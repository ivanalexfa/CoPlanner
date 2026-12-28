import { Pool, type PoolClient, type QueryResult, type QueryResultRow, types } from "pg";

// Mantener columnas PostgreSQL DATE (OID 1082) como strings "YYYY-MM-DD"
// para coincidir con inputs <input type="date">, Zod y la lógica de dominio.
types.setTypeParser(1082, (value: string) => value);

const globalForPg = globalThis as unknown as {
  __coplannerPgPool?: Pool;
};

function createPool(): Pool {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error(
      "Falta la variable DATABASE_URL en .env.local. Ejecuta 'Configurar CoPlanner.bat' para configurarla."
    );
  }
  const pool = new Pool({
    connectionString,
    max: 15,
    idleTimeoutMillis: 300000,
    connectionTimeoutMillis: 5000,
    keepAlive: true,
    keepAliveInitialDelayMillis: 10000,
  });
  pool.on("error", () => {
    // Descartar limpiamente conexiones inactivas cerradas por el sistema operativo
  });
  return pool;
}

export function getPool(): Pool {
  if (!globalForPg.__coplannerPgPool) {
    globalForPg.__coplannerPgPool = createPool();
  }
  return globalForPg.__coplannerPgPool;
}

export async function query<T extends QueryResultRow = QueryResultRow>(
  text: string,
  params?: unknown[]
): Promise<QueryResult<T>> {
  return getPool().query<T>(text, params);
}

export async function withTransaction<T>(
  fn: (client: PoolClient) => Promise<T>
): Promise<T> {
  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}
