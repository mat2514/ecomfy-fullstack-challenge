import { z } from 'zod';

const num = (def: number) => z.coerce.number().int().nonnegative().default(def);

const schema = z.object({
  PORT: z.coerce.number().int().positive().default(3000),
  HOST: z.string().default('0.0.0.0'),
  DATABASE_URL: z.string().default('postgres://postgres:postgres@localhost:5432/ecomfy'),
  DB_POOL_MAX: z.coerce.number().int().positive().default(20),
  TELEPHONY_PROVIDER: z.enum(['simulator']).default('simulator'),
  // Ciclo de vida (ADR-003)
  QUEUE_MAX_WAIT_MS: num(20000),
  RING_TIMEOUT_MS: num(30000),
  DISCONNECT_GRACE_MS: num(5000),
  POST_ACCEPT_GRACE_MS: num(15000),
  WRAP_UP_MS: num(3000),
  // Simulador
  SIM_BRIDGE_DELAY_MS: num(300),
  // Tiempo real (ADR-006)
  WS_PING_INTERVAL_MS: num(10000),
  MONITOR_FLUSH_MS: num(100),
  SWEEP_INTERVAL_MS: num(250),
  // Estáticos del frontend
  WEB_DIST: z.string().default('web/dist'),
});

export type AppConfig = z.infer<typeof schema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const parsed = schema.safeParse(env);
  if (!parsed.success) {
    const msg = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    throw new Error(`Configuración inválida: ${msg}`);
  }
  return parsed.data;
}
