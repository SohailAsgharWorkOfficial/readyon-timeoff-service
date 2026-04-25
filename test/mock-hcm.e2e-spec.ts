import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { HttpExceptionEnvelopeFilter } from '../src/common/http-exception.filter';

describe('Mock HCM (e2e)', () => {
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

  afterAll(async () => {
    await dataSource.destroy();
    await app.close();
  });

  it('reset then fetch balances', async () => {
    await request(app.getHttpServer()).post('/v1/mock-hcm/reset').expect(201);

    const res = await request(app.getHttpServer())
      .get('/v1/mock-hcm/balances/ext-employee-123/ext-location-CHI')
      .expect(200);

    expect(res.body.availableDays).toBe(10);
    expect(res.body.reservedDays).toBe(0);
  });

  it('rejects invalid employee/location pair', async () => {
    const res = await request(app.getHttpServer())
      .get('/v1/mock-hcm/balances/ext-employee-123/ext-location-NYC')
      .expect(404);

    expect(res.body?.error?.message).toContain('Invalid employee/location combination');
  });

  it('files time off and rejects insufficient balance', async () => {
    await request(app.getHttpServer())
      .post('/v1/mock-hcm/file-time-off')
      .send({ employeeId: 'ext-employee-123', locationId: 'ext-location-CHI', requestedDays: 3 })
      .expect(201);

    const after = await request(app.getHttpServer())
      .get('/v1/mock-hcm/balances/ext-employee-123/ext-location-CHI')
      .expect(200);

    expect(after.body.availableDays).toBe(7);
    expect(after.body.reservedDays).toBe(3);

    const insufficient = await request(app.getHttpServer())
      .post('/v1/mock-hcm/file-time-off')
      .send({ employeeId: 'ext-employee-123', locationId: 'ext-location-CHI', requestedDays: 100 })
      .expect(422);

    expect(insufficient.body?.error?.code).toBe('INSUFFICIENT_BALANCE');
  });

  it('supports failure simulation (next request fails)', async () => {
    await request(app.getHttpServer())
      .post('/v1/mock-hcm/balance-change')
      .send({
        employeeId: 'ext-employee-123',
        locationId: 'ext-location-CHI',
        simulate: { mode: 'error', failNext: 1, errorStatus: 503, errorCode: 'HCM_UNAVAILABLE' },
      })
      .expect(201);

    const res = await request(app.getHttpServer())
      .post('/v1/mock-hcm/file-time-off')
      .send({ employeeId: 'ext-employee-123', locationId: 'ext-location-CHI', requestedDays: 1 })
      .expect(503);

    expect(res.body?.error?.code).toBe('HCM_UNAVAILABLE');
  });
});
