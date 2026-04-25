import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { HttpExceptionEnvelopeFilter } from '../src/common/http-exception.filter';

describe('Time-off full API flows (e2e)', () => {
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

  it('1-7: seed, create, approve, deduct, bonus batch sync, visible, overdraw rejected', async () => {
    // 1) Seed mock HCM and local balance.
    await request(app.getHttpServer()).post('/v1/mock-hcm/reset').expect(201);
    await request(app.getHttpServer())
      .post('/v1/sync/hcm/batch-balances')
      .send({ balances: [{ employeeId: 'ext-employee-123', locationId: 'ext-location-CHI', availableDays: 10 }] })
      .expect(202);

    // 2) Employee creates request.
    const created = await request(app.getHttpServer())
      .post('/v1/time-off/requests')
      .set('Idempotency-Key', 'flow-req-1')
      .send({ employeeId: 'ext-employee-123', locationId: 'ext-location-CHI', requestedDays: 2 })
      .expect(201);

    expect(created.body.status).toBe('PENDING');

    // 3) Manager approves request.
    const approved = await request(app.getHttpServer())
      .post(`/v1/time-off/requests/${created.body.id}/approve`)
      .expect(201);
    expect(approved.body.status).toBe('APPROVED');

    // 4) Balance is deducted.
    const afterApproval = await request(app.getHttpServer())
      .get('/v1/balances/ext-employee-123/ext-location-CHI')
      .expect(200);
    expect(afterApproval.body.local.availableDays).toBe(8);
    expect(afterApproval.body.local.reservedDays).toBe(0);

    // 5) Batch sync adds anniversary bonus.
    await request(app.getHttpServer())
      .post('/v1/sync/hcm/batch-balances')
      .send({ balances: [{ employeeId: 'ext-employee-123', locationId: 'ext-location-CHI', availableDays: 18 }] })
      .expect(202);

    // 6) New balance is visible.
    const afterBonus = await request(app.getHttpServer())
      .get('/v1/balances/ext-employee-123/ext-location-CHI')
      .expect(200);
    expect(afterBonus.body.local.availableDays).toBe(18);
    expect(afterBonus.body.local.reservedDays).toBe(0);

    // 7) Overdraw attempt is rejected.
    const overdraw = await request(app.getHttpServer())
      .post('/v1/time-off/requests')
      .set('Idempotency-Key', 'flow-overdraw')
      .send({ employeeId: 'ext-employee-123', locationId: 'ext-location-CHI', requestedDays: 1000 })
      .expect(422);
    expect(overdraw.body?.error?.code).toBe('INSUFFICIENT_BALANCE');
  });
});
