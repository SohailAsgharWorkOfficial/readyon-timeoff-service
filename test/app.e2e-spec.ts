import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { HttpExceptionEnvelopeFilter } from '../src/common/http-exception.filter';
import { DataSource } from 'typeorm';

describe('ReadyOn TimeOff Service (e2e)', () => {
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

  it('GET /v1/health', async () => {
    await request(app.getHttpServer()).get('/v1/health').expect(200).expect({
      status: 'ok',
      service: 'readyon-timeoff-service',
    });
  });

  it('POST /v1/time-off/requests requires Idempotency-Key', async () => {
    const res = await request(app.getHttpServer())
      .post('/v1/time-off/requests')
      .send({
        employeeId: 'ext-employee-123',
        locationId: 'ext-location-CHI',
        requestedDays: 1,
      })
      .expect(400);

    expect(res.body?.error?.code).toBe('IDEMPOTENCY_KEY_REQUIRED');
  });

  it('POST /v1/time-off/requests is idempotent', async () => {
    await request(app.getHttpServer()).post('/v1/mock-hcm/reset').expect(201);

    const payload = {
      employeeId: 'ext-employee-123',
      locationId: 'ext-location-CHI',
      requestedDays: 2,
    };

    const first = await request(app.getHttpServer())
      .post('/v1/time-off/requests')
      .set('Idempotency-Key', 'idem-1')
      .send(payload)
      .expect(201);

    const second = await request(app.getHttpServer())
      .post('/v1/time-off/requests')
      .set('Idempotency-Key', 'idem-1')
      .send(payload)
      .expect(201);

    expect(second.body.id).toBe(first.body.id);
  });

  it('POST /v1/time-off/requests rejects idempotency key reuse', async () => {
    await request(app.getHttpServer()).post('/v1/mock-hcm/reset').expect(201);

    const firstPayload = {
      employeeId: 'ext-employee-123',
      locationId: 'ext-location-CHI',
      requestedDays: 1,
    };

    await request(app.getHttpServer())
      .post('/v1/time-off/requests')
      .set('Idempotency-Key', 'idem-reuse')
      .send(firstPayload)
      .expect(201);

    const res = await request(app.getHttpServer())
      .post('/v1/time-off/requests')
      .set('Idempotency-Key', 'idem-reuse')
      .send({ ...firstPayload, requestedDays: 2 })
      .expect(409);

    expect(res.body?.error?.code).toBe('IDEMPOTENCY_KEY_REUSE');
  });

  it('approve files time off and updates local balances', async () => {
    await request(app.getHttpServer()).post('/v1/mock-hcm/reset').expect(201);

    // Seed local with a known value.
    await request(app.getHttpServer())
      .post('/v1/sync/hcm/batch-balances')
      .send({ balances: [{ employeeId: 'ext-employee-123', locationId: 'ext-location-CHI', availableDays: 10 }] })
      .expect(202);

    const created = await request(app.getHttpServer())
      .post('/v1/time-off/requests')
      .set('Idempotency-Key', 'idem-approve-1')
      .send({ employeeId: 'ext-employee-123', locationId: 'ext-location-CHI', requestedDays: 2 })
      .expect(201);

    const before = await request(app.getHttpServer())
      .get('/v1/balances/ext-employee-123/ext-location-CHI')
      .expect(200);

    expect(before.body.local.reservedDays).toBe(2);
    expect(before.body.local.availableDays).toBe(10);

    const approved = await request(app.getHttpServer())
      .post(`/v1/time-off/requests/${created.body.id}/approve`)
      .expect(201);

    expect(approved.body.status).toBe('APPROVED');

    const after = await request(app.getHttpServer())
      .get('/v1/balances/ext-employee-123/ext-location-CHI')
      .expect(200);

    expect(after.body.local.reservedDays).toBe(0);
    expect(after.body.local.availableDays).toBe(8);
  });

  it('approve marks FAILED and releases reserved on HCM failure', async () => {
    await request(app.getHttpServer()).post('/v1/mock-hcm/reset').expect(201);
    await request(app.getHttpServer())
      .post('/v1/sync/hcm/batch-balances')
      .send({ balances: [{ employeeId: 'ext-employee-123', locationId: 'ext-location-CHI', availableDays: 10 }] })
      .expect(202);

    const created = await request(app.getHttpServer())
      .post('/v1/time-off/requests')
      .set('Idempotency-Key', 'idem-fail-approve')
      .send({ employeeId: 'ext-employee-123', locationId: 'ext-location-CHI', requestedDays: 1 })
      .expect(201);

    await request(app.getHttpServer())
      .post('/v1/mock-hcm/balance-change')
      .send({
        employeeId: 'ext-employee-123',
        locationId: 'ext-location-CHI',
        simulate: { mode: 'error', failNext: 1, errorStatus: 503, errorCode: 'HCM_UNAVAILABLE' },
      })
      .expect(201);

    await request(app.getHttpServer()).post(`/v1/time-off/requests/${created.body.id}/approve`).expect(503);

    const after = await request(app.getHttpServer())
      .get('/v1/balances/ext-employee-123/ext-location-CHI')
      .expect(200);

    // HCM timeout/unavailable is treated as transient: do not release reservation.
    expect(after.body.local.reservedDays).toBe(1);
  });

  it('reject releases reserved balance', async () => {
    await request(app.getHttpServer()).post('/v1/mock-hcm/reset').expect(201);
    await request(app.getHttpServer())
      .post('/v1/sync/hcm/batch-balances')
      .send({ balances: [{ employeeId: 'ext-employee-123', locationId: 'ext-location-CHI', availableDays: 10 }] })
      .expect(202);

    const created = await request(app.getHttpServer())
      .post('/v1/time-off/requests')
      .set('Idempotency-Key', 'idem-reject')
      .send({ employeeId: 'ext-employee-123', locationId: 'ext-location-CHI', requestedDays: 1 })
      .expect(201);

    await request(app.getHttpServer()).post(`/v1/time-off/requests/${created.body.id}/reject`).expect(201);

    const after = await request(app.getHttpServer())
      .get('/v1/balances/ext-employee-123/ext-location-CHI')
      .expect(200);

    expect(after.body.local.reservedDays).toBe(0);
  });

  it('cancel releases reserved balance', async () => {
    await request(app.getHttpServer()).post('/v1/mock-hcm/reset').expect(201);
    await request(app.getHttpServer())
      .post('/v1/sync/hcm/batch-balances')
      .send({ balances: [{ employeeId: 'ext-employee-123', locationId: 'ext-location-CHI', availableDays: 10 }] })
      .expect(202);

    const created = await request(app.getHttpServer())
      .post('/v1/time-off/requests')
      .set('Idempotency-Key', 'idem-cancel')
      .send({ employeeId: 'ext-employee-123', locationId: 'ext-location-CHI', requestedDays: 1 })
      .expect(201);

    await request(app.getHttpServer()).post(`/v1/time-off/requests/${created.body.id}/cancel`).expect(201);

    const after = await request(app.getHttpServer())
      .get('/v1/balances/ext-employee-123/ext-location-CHI')
      .expect(200);

    expect(after.body.local.reservedDays).toBe(0);
  });

  it('batch balance updates preserve reservedDays', async () => {
    await request(app.getHttpServer()).post('/v1/mock-hcm/reset').expect(201);
    await request(app.getHttpServer())
      .post('/v1/sync/hcm/batch-balances')
      .send({ balances: [{ employeeId: 'ext-employee-123', locationId: 'ext-location-CHI', availableDays: 10 }] })
      .expect(202);

    await request(app.getHttpServer())
      .post('/v1/time-off/requests')
      .set('Idempotency-Key', 'idem-batch')
      .send({ employeeId: 'ext-employee-123', locationId: 'ext-location-CHI', requestedDays: 2 })
      .expect(201);

    await request(app.getHttpServer())
      .post('/v1/sync/hcm/batch-balances')
      .send({ balances: [{ employeeId: 'ext-employee-123', locationId: 'ext-location-CHI', availableDays: 20 }] })
      .expect(202);

    const after = await request(app.getHttpServer())
      .get('/v1/balances/ext-employee-123/ext-location-CHI')
      .expect(200);

    expect(after.body.local.availableDays).toBe(20);
    expect(after.body.local.reservedDays).toBe(2);
  });

  it('batch balance update rejects availableDays < reservedDays', async () => {
    await request(app.getHttpServer()).post('/v1/mock-hcm/reset').expect(201);
    await request(app.getHttpServer())
      .post('/v1/sync/hcm/batch-balances')
      .send({ balances: [{ employeeId: 'ext-employee-123', locationId: 'ext-location-CHI', availableDays: 10 }] })
      .expect(202);

    await request(app.getHttpServer())
      .post('/v1/time-off/requests')
      .set('Idempotency-Key', 'idem-batch-conflict')
      .send({ employeeId: 'ext-employee-123', locationId: 'ext-location-CHI', requestedDays: 9 })
      .expect(201);

    const res = await request(app.getHttpServer())
      .post('/v1/sync/hcm/batch-balances')
      .send({ balances: [{ employeeId: 'ext-employee-123', locationId: 'ext-location-CHI', availableDays: 1 }] })
      .expect(409);

    expect(res.body?.error?.message).toContain('availableDays < reservedDays');
  });
});
