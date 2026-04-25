import { rmSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';
import { buildTypeOrmOptions } from './typeorm.options';

describe('buildTypeOrmOptions', () => {
  it('builds sqlite in-memory config', () => {
    process.env.DB_PATH = ':memory:';
    process.env.TYPEORM_SYNCHRONIZE = 'true';
    const opts = buildTypeOrmOptions();
    expect(opts.type).toBe('sqlite');
    expect(opts.database).toBe(':memory:');
    expect(opts.synchronize).toBe(true);
  });

  it('creates database directory when needed', () => {
    const base = join(tmpdir(), `readyon-timeoff-${Date.now()}`);
    const dbPath = join(base, 'data', 'test.sqlite');
    process.env.DB_PATH = dbPath;
    process.env.TYPEORM_SYNCHRONIZE = 'false';

    const opts = buildTypeOrmOptions();
    expect(opts.database).toBe(dbPath);

    rmSync(base, { recursive: true, force: true });
  });
});

