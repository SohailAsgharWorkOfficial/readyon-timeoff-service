import { TypeOrmModuleOptions } from '@nestjs/typeorm';
import { existsSync, mkdirSync } from 'fs';
import { dirname } from 'path';
import { BalanceEntity } from '../balances/entities/balance.entity';
import { TimeOffRequestEntity } from '../requests/entities/time-off-request.entity';

function booleanFromEnv(value: string | undefined, defaultValue: boolean): boolean {
  if (value === undefined) return defaultValue;
  return value.toLowerCase() === 'true' || value === '1';
}

export function buildTypeOrmOptions(): TypeOrmModuleOptions {
  const dbPath = process.env.DB_PATH ?? 'data/readyon.sqlite';
  const synchronize = booleanFromEnv(process.env.TYPEORM_SYNCHRONIZE, false);
  const logging = booleanFromEnv(process.env.TYPEORM_LOGGING, false);

  if (dbPath !== ':memory:') {
    const dir = dirname(dbPath);
    if (dir && dir !== '.' && !existsSync(dir)) {
      mkdirSync(dir, { recursive: true });
    }
  }

  return {
    type: 'sqlite',
    database: dbPath,
    autoLoadEntities: true,
    entities: [BalanceEntity, TimeOffRequestEntity],
    synchronize,
    logging,
  };
}
