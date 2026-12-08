import 'dotenv/config';
import { DataSource } from 'typeorm';
import { entities } from '../entities';

export const AppDataSource = new DataSource({
  type: 'postgres',
  host: process.env.DB_HOST ?? 'localhost',
  port: parseInt(process.env.DB_PORT ?? '5432', 10),
  username: process.env.DB_USERNAME ?? 'pharmacy',
  password: process.env.DB_PASSWORD ?? 'pharmacy',
  database: process.env.DB_DATABASE ?? 'pharmacy_pos',
  entities,
  migrations: [__dirname + '/migrations/*.{ts,js}'],
  synchronize: false,
  logging: process.env.DB_LOGGING === 'true',
});

