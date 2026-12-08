export interface AppConfig {
  nodeEnv: string;
  port: number;
  frontendUrl: string;
  db: {
    host: string;
    port: number;
    username: string;
    password: string;
    database: string;
    logging: boolean;
  };
  jwt: { secret: string; expiresIn: string };
  seed: { ownerName: string; ownerEmail: string; ownerPassword: string };
}

export default (): AppConfig => ({
  nodeEnv: process.env.NODE_ENV ?? 'development',
  port: parseInt(process.env.PORT ?? '3000', 10),
  frontendUrl: process.env.FRONTEND_URL ?? 'http://localhost:5173',
  db: {
    host: process.env.DB_HOST ?? 'localhost',
    port: parseInt(process.env.DB_PORT ?? '5432', 10),
    username: process.env.DB_USERNAME ?? 'pharmacy',
    password: process.env.DB_PASSWORD ?? 'pharmacy',
    database: process.env.DB_DATABASE ?? 'pharmacy_pos',
    logging: process.env.DB_LOGGING === 'true',
  },
  jwt: {
    secret: process.env.JWT_SECRET ?? '',
    expiresIn: process.env.JWT_EXPIRES_IN ?? '12h',
  },
  seed: {
    ownerName: process.env.SEED_OWNER_NAME ?? 'Pharmacy Owner',
    ownerEmail: process.env.SEED_OWNER_EMAIL ?? 'owner@pharmacy.local',
    ownerPassword: process.env.SEED_OWNER_PASSWORD ?? 'Owner123!',
  },
});

export function validateEnv(config: Record<string, unknown>) {
  if (config.NODE_ENV === 'production' && !config.JWT_SECRET) {
    throw new Error('JWT_SECRET is required in production');
  }
  if (config.JWT_SECRET && String(config.JWT_SECRET).length < 32) {
    throw new Error('JWT_SECRET must be at least 32 characters');
  }
  return config;
}
