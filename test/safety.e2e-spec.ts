import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { HttpExceptionEnvelopeFilter } from '../src/common/http-exception.filter';

describe('Safety behaviors (e2e)', () => {
  let app: INestApplication;
  let dataSource: DataSource;

  beforeAll(async () => {
    process.env.DB_PATH = ':memory:';
    process.env.TYPEORM_SYNCHRONIZE = 'true';

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    app.useGlobalFilters(new HttpExceptionEnvelopeFilter());
    app.setGlobalPrefix('v1');
    await app.init();

    dataSource = app.get(DataSource);
  });

  beforeEach(async () => {
    await dataSource.synchronize(true);
  });

  afterAll(async () => {
    await dataSource.destroy();
    await app.close();
  });

  it('8: HCM timeout returns safe error (approval keeps reservation)', async () => {
    await request(app.getHttpServer()).post('/v1/mock-hcm/reset').expect(201);
    await request(app.getHttpServer())
      .post('/v1/sync/hcm/batch-balances')
      .send({ balances: [{ employeeId: 'ext-employee-123', locationId: 'ext-location-CHI', availableDays: 10 }] })
      .expect(202);

    const created = await request(app.getHttpServer())
      .post('/v1/time-off/requests')
      .set('Idempotency-Key', 'timeout-req')
      .send({ employeeId: 'ext-employee-123', locationId: 'ext-location-CHI', requestedDays: 1 })
      .expect(201);

    // Fail the next HCM call.
    await request(app.getHttpServer())
      .post('/v1/mock-hcm/balance-change')
      .send({
        employeeId: 'ext-employee-123',
        locationId: 'ext-location-CHI',
        simulate: { mode: 'timeout', failNext: 1, delayMs: 1, errorStatus: 503, errorCode: 'HCM_UNAVAILABLE' },
      })
      .expect(201);

    const res = await request(app.getHttpServer())
      .post(`/v1/time-off/requests/${created.body.id}/approve`)
      .expect(503);
    expect(res.body?.error?.code).toBe('HCM_UNAVAILABLE');

    const after = await request(app.getHttpServer())
      .get('/v1/balances/ext-employee-123/ext-location-CHI')
      .expect(200);
    expect(after.body.local.reservedDays).toBe(1);
    expect(after.body.local.availableDays).toBe(10);
  });

  it('9: two concurrent requests cannot overdraw balance', async () => {
    await request(app.getHttpServer()).post('/v1/mock-hcm/reset').expect(201);
    await request(app.getHttpServer())
      .post('/v1/sync/hcm/batch-balances')
      .send({ balances: [{ employeeId: 'ext-employee-123', locationId: 'ext-location-CHI', availableDays: 3 }] })
      .expect(202);

    const server = app.getHttpServer();

    const [a, b] = await Promise.all([
      request(server)
        .post('/v1/time-off/requests')
        .set('Idempotency-Key', 'conc-a')
        .send({ employeeId: 'ext-employee-123', locationId: 'ext-location-CHI', requestedDays: 2 }),
      request(server)
        .post('/v1/time-off/requests')
        .set('Idempotency-Key', 'conc-b')
        .send({ employeeId: 'ext-employee-123', locationId: 'ext-location-CHI', requestedDays: 2 }),
    ]);

    const statuses = [a.status, b.status].sort();
    expect(statuses).toEqual([201, 422]);

    const after = await request(server).get('/v1/balances/ext-employee-123/ext-location-CHI').expect(200);
    expect(after.body.local.availableDays).toBe(3);
    expect(after.body.local.reservedDays).toBe(2);
    expect(after.body.local.availableDays - after.body.local.reservedDays).toBeGreaterThanOrEqual(0);
  });
});
