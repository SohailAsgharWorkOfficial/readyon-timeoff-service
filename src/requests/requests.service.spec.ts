import { Test, TestingModule } from '@nestjs/testing';
import { TypeOrmModule, getRepositoryToken } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { BalanceEntity } from '../balances/entities/balance.entity';
import { AppException } from '../common/app-exception';
import { MockHcmService } from '../mock-hcm/mock-hcm.service';
import { TimeOffRequestEntity } from './entities/time-off-request.entity';
import { RequestsService } from './requests.service';
import { WriteLockService } from '../common/write-lock.service';

describe('RequestsService', () => {
  let moduleRef: TestingModule;
  let dataSource: DataSource;
  let requestsService: RequestsService;
  let mockHcmService: MockHcmService;
  let balancesRepository: Repository<BalanceEntity>;

  beforeAll(async () => {
    moduleRef = await Test.createTestingModule({
      imports: [
        TypeOrmModule.forRoot({
          type: 'sqlite',
          database: ':memory:',
          synchronize: true,
          entities: [BalanceEntity, TimeOffRequestEntity],
        }),
        TypeOrmModule.forFeature([BalanceEntity, TimeOffRequestEntity]),
      ],
      providers: [RequestsService, MockHcmService, WriteLockService],
    }).compile();

    dataSource = moduleRef.get(DataSource);
    requestsService = moduleRef.get(RequestsService);
    mockHcmService = moduleRef.get(MockHcmService);
    balancesRepository = moduleRef.get(getRepositoryToken(BalanceEntity));
  });

  beforeEach(async () => {
    await dataSource.synchronize(true);
    mockHcmService.reset();
  });

  afterAll(async () => {
    await dataSource.destroy();
    await moduleRef?.close?.();
  });

  it('1. request succeeds when local and HCM balance are enough', async () => {
    const created = await requestsService.createPending({
      idempotencyKey: 'idem-1',
      dto: {
        employeeId: 'ext-employee-123',
        locationId: 'ext-location-CHI',
        requestedDays: 2,
      },
    });

    expect(created.status).toBe('PENDING');
    const bal = await balancesRepository.findOne({ where: { employeeId: 'ext-employee-123', locationId: 'ext-location-CHI' } });
    expect(bal).toBeTruthy();
    expect(bal?.availableDays).toBe(10);
    expect(bal?.reservedDays).toBe(2);
    expect(bal?.availableDays! - bal?.reservedDays!).toBeGreaterThanOrEqual(0);
  });

  it('2. request fails when local balance is insufficient', async () => {
    await balancesRepository.save(
      balancesRepository.create({
        employeeId: 'ext-employee-123',
        locationId: 'ext-location-CHI',
        availableDays: 1,
        reservedDays: 0,
        lastSyncedAt: new Date(),
      }),
    );

    await expect(
      requestsService.createPending({
        idempotencyKey: 'idem-local-insufficient',
        dto: {
          employeeId: 'ext-employee-123',
          locationId: 'ext-location-CHI',
          requestedDays: 2,
        },
      }),
    ).rejects.toMatchObject({ code: 'INSUFFICIENT_BALANCE' });
  });

  it('3. request fails when HCM balance is insufficient', async () => {
    mockHcmService.applyBalanceChange({
      employeeId: 'ext-employee-123',
      locationId: 'ext-location-CHI',
      setAvailableDays: 1,
    });

    await balancesRepository.save(
      balancesRepository.create({
        employeeId: 'ext-employee-123',
        locationId: 'ext-location-CHI',
        availableDays: 10,
        reservedDays: 0,
        lastSyncedAt: new Date(),
      }),
    );

    await expect(
      requestsService.createPending({
        idempotencyKey: 'idem-hcm-insufficient',
        dto: {
          employeeId: 'ext-employee-123',
          locationId: 'ext-location-CHI',
          requestedDays: 2,
        },
      }),
    ).rejects.toMatchObject({ code: 'INSUFFICIENT_BALANCE' });
  });

  it('4. invalid employee/location is rejected', async () => {
    await expect(
      requestsService.createPending({
        idempotencyKey: 'idem-invalid-dim',
        dto: {
          employeeId: 'ext-employee-123',
          locationId: 'ext-location-NYC',
          requestedDays: 1,
        },
      }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('5. approval succeeds and deducts balance', async () => {
    await balancesRepository.save(
      balancesRepository.create({
        employeeId: 'ext-employee-123',
        locationId: 'ext-location-CHI',
        availableDays: 10,
        reservedDays: 0,
        lastSyncedAt: new Date(),
      }),
    );

    const created = await requestsService.createPending({
      idempotencyKey: 'idem-approve',
      dto: { employeeId: 'ext-employee-123', locationId: 'ext-location-CHI', requestedDays: 2 },
    });

    const approved = await requestsService.approve(created.id);
    expect(approved.status).toBe('APPROVED');

    const bal = await balancesRepository.findOne({ where: { employeeId: 'ext-employee-123', locationId: 'ext-location-CHI' } });
    expect(bal?.availableDays).toBe(8);
    expect(bal?.reservedDays).toBe(0);
    expect(bal?.availableDays! - bal?.reservedDays!).toBeGreaterThanOrEqual(0);
  });

  it('6. approval failure releases reserved balance', async () => {
    await balancesRepository.save(
      balancesRepository.create({
        employeeId: 'ext-employee-123',
        locationId: 'ext-location-CHI',
        availableDays: 10,
        reservedDays: 0,
        lastSyncedAt: new Date(),
      }),
    );

    const created = await requestsService.createPending({
      idempotencyKey: 'idem-approve-fail',
      dto: { employeeId: 'ext-employee-123', locationId: 'ext-location-CHI', requestedDays: 1 },
    });

    mockHcmService.setFailureSimulation({ mode: 'error', failNext: 1, errorStatus: 500, errorCode: 'INTERNAL' });

    const failed = await requestsService.approve(created.id);
    expect(failed.status).toBe('FAILED');

    const bal = await balancesRepository.findOne({ where: { employeeId: 'ext-employee-123', locationId: 'ext-location-CHI' } });
    expect(bal?.reservedDays).toBe(0);
    expect(bal?.availableDays! - bal?.reservedDays!).toBeGreaterThanOrEqual(0);
  });

  it('7. reject releases reserved balance', async () => {
    await balancesRepository.save(
      balancesRepository.create({
        employeeId: 'ext-employee-123',
        locationId: 'ext-location-CHI',
        availableDays: 10,
        reservedDays: 0,
        lastSyncedAt: new Date(),
      }),
    );

    const created = await requestsService.createPending({
      idempotencyKey: 'idem-reject',
      dto: { employeeId: 'ext-employee-123', locationId: 'ext-location-CHI', requestedDays: 1 },
    });

    const rejected = await requestsService.reject(created.id);
    expect(rejected.status).toBe('REJECTED');

    const bal = await balancesRepository.findOne({ where: { employeeId: 'ext-employee-123', locationId: 'ext-location-CHI' } });
    expect(bal?.reservedDays).toBe(0);
  });

  it('8. cancel releases reserved balance', async () => {
    await balancesRepository.save(
      balancesRepository.create({
        employeeId: 'ext-employee-123',
        locationId: 'ext-location-CHI',
        availableDays: 10,
        reservedDays: 0,
        lastSyncedAt: new Date(),
      }),
    );

    const created = await requestsService.createPending({
      idempotencyKey: 'idem-cancel',
      dto: { employeeId: 'ext-employee-123', locationId: 'ext-location-CHI', requestedDays: 1 },
    });

    const cancelled = await requestsService.cancel(created.id);
    expect(cancelled.status).toBe('CANCELLED');

    const bal = await balancesRepository.findOne({ where: { employeeId: 'ext-employee-123', locationId: 'ext-location-CHI' } });
    expect(bal?.reservedDays).toBe(0);
  });

  it('9. duplicate idempotency key returns existing request', async () => {
    const first = await requestsService.createPending({
      idempotencyKey: 'idem-dup',
      dto: { employeeId: 'ext-employee-123', locationId: 'ext-location-CHI', requestedDays: 2 },
    });

    const second = await requestsService.createPending({
      idempotencyKey: 'idem-dup',
      dto: { employeeId: 'ext-employee-123', locationId: 'ext-location-CHI', requestedDays: 2 },
    });

    expect(second.id).toBe(first.id);

    const bal = await balancesRepository.findOne({ where: { employeeId: 'ext-employee-123', locationId: 'ext-location-CHI' } });
    expect(bal?.reservedDays).toBe(2);
  });

  it('rejects missing idempotency key', async () => {
    await expect(
      requestsService.createPending({
        idempotencyKey: undefined,
        dto: { employeeId: 'ext-employee-123', locationId: 'ext-location-CHI', requestedDays: 1 },
      }),
    ).rejects.toMatchObject({ code: 'IDEMPOTENCY_KEY_REQUIRED' });
  });

  it('rejects idempotency key reuse with different payload', async () => {
    await requestsService.createPending({
      idempotencyKey: 'idem-reuse-payload',
      dto: { employeeId: 'ext-employee-123', locationId: 'ext-location-CHI', requestedDays: 1 },
    });

    await expect(
      requestsService.createPending({
        idempotencyKey: 'idem-reuse-payload',
        dto: { employeeId: 'ext-employee-123', locationId: 'ext-location-CHI', requestedDays: 2 },
      }),
    ).rejects.toMatchObject({ code: 'IDEMPOTENCY_KEY_REUSE' });
  });

  it('rejects too-long idempotency key', async () => {
    await expect(
      requestsService.createPending({
        idempotencyKey: 'x'.repeat(129),
        dto: { employeeId: 'ext-employee-123', locationId: 'ext-location-CHI', requestedDays: 1 },
      }),
    ).rejects.toMatchObject({ code: 'INVALID_INPUT' });
  });

  it('fails closed when HCM throws a non-AppException', async () => {
    const spy = jest.spyOn(mockHcmService, 'getMockBalance').mockImplementation(() => {
      throw new Error('boom');
    });

    await expect(
      requestsService.createPending({
        idempotencyKey: 'idem-hcm-nonapp',
        dto: { employeeId: 'ext-employee-123', locationId: 'ext-location-CHI', requestedDays: 1 },
      }),
    ).rejects.toMatchObject({ code: 'HCM_UNAVAILABLE' });

    spy.mockRestore();
  });

  it('rejects when local balance invariant is already broken (availableDays < reservedDays)', async () => {
    await balancesRepository.save(
      balancesRepository.create({
        employeeId: 'ext-employee-123',
        locationId: 'ext-location-CHI',
        availableDays: 1,
        reservedDays: 2,
        lastSyncedAt: new Date(),
      }),
    );

    await expect(
      requestsService.createPending({
        idempotencyKey: 'idem-broken-local',
        dto: { employeeId: 'ext-employee-123', locationId: 'ext-location-CHI', requestedDays: 1 },
      }),
    ).rejects.toMatchObject({ code: 'INTERNAL' });
  });

  it('reject throws INTERNAL if releasing more than reserved (detects invariant breach)', async () => {
    // Create request/balance in an inconsistent state
    await balancesRepository.save(
      balancesRepository.create({
        employeeId: 'ext-employee-123',
        locationId: 'ext-location-CHI',
        availableDays: 10,
        reservedDays: 0,
        lastSyncedAt: new Date(),
      }),
    );

    const requestRepo = dataSource.getRepository(TimeOffRequestEntity);
    const req = await requestRepo.save(
      requestRepo.create({
        employeeId: 'ext-employee-123',
        locationId: 'ext-location-CHI',
        requestedDays: 1,
        status: 'PENDING',
        idempotencyKey: 'idem-inconsistent-release',
        hcmReferenceId: null,
        failureReason: null,
      }),
    );

    await expect(requestsService.reject(req.id)).rejects.toMatchObject({ code: 'INTERNAL' });
  });

  it('approve throws INTERNAL if reservedDays < requestedDays for pending request (invariant)', async () => {
    await balancesRepository.save(
      balancesRepository.create({
        employeeId: 'ext-employee-123',
        locationId: 'ext-location-CHI',
        availableDays: 10,
        reservedDays: 0,
        lastSyncedAt: new Date(),
      }),
    );

    const requestRepo = dataSource.getRepository(TimeOffRequestEntity);
    const req = await requestRepo.save(
      requestRepo.create({
        employeeId: 'ext-employee-123',
        locationId: 'ext-location-CHI',
        requestedDays: 2,
        status: 'PENDING',
        idempotencyKey: 'idem-invariant-reserved',
        hcmReferenceId: null,
        failureReason: null,
      }),
    );

    await expect(requestsService.approve(req.id)).rejects.toMatchObject({ code: 'INTERNAL' });
  });

  it('approve throws CONFLICT if request is changed between HCM call and finalize', async () => {
    await balancesRepository.save(
      balancesRepository.create({
        employeeId: 'ext-employee-123',
        locationId: 'ext-location-CHI',
        availableDays: 10,
        reservedDays: 1,
        lastSyncedAt: new Date(),
      }),
    );

    const requestRepo = dataSource.getRepository(TimeOffRequestEntity);
    const req = await requestRepo.save(
      requestRepo.create({
        employeeId: 'ext-employee-123',
        locationId: 'ext-location-CHI',
        requestedDays: 1,
        status: 'PENDING',
        idempotencyKey: 'idem-approve-race',
        hcmReferenceId: 'client-req',
        failureReason: null,
      }),
    );

    const fileSpy = jest.spyOn(mockHcmService, 'fileTimeOff').mockImplementation(async (input: any) => {
      await requestRepo.update({ id: req.id }, { status: 'CANCELLED' });
      return { hcmReferenceId: `mock-hcm-${input.clientRequestId ?? 'x'}`, balance: mockHcmService.getMockBalance(input.employeeId, input.locationId) } as any;
    });

    await expect(requestsService.approve(req.id)).rejects.toMatchObject({ code: 'CONFLICT' });
    fileSpy.mockRestore();
  });

  it('approve returns request if deterministic HCM failure occurs but request is no longer pending', async () => {
    await balancesRepository.save(
      balancesRepository.create({
        employeeId: 'ext-employee-123',
        locationId: 'ext-location-CHI',
        availableDays: 10,
        reservedDays: 1,
        lastSyncedAt: new Date(),
      }),
    );

    const requestRepo = dataSource.getRepository(TimeOffRequestEntity);
    const req = await requestRepo.save(
      requestRepo.create({
        employeeId: 'ext-employee-123',
        locationId: 'ext-location-CHI',
        requestedDays: 1,
        status: 'PENDING',
        idempotencyKey: 'idem-hcm-fail-nonpending',
        hcmReferenceId: 'client-req-2',
        failureReason: null,
      }),
    );

    const fileSpy = jest.spyOn(mockHcmService, 'fileTimeOff').mockImplementation(async () => {
      await requestRepo.update({ id: req.id }, { status: 'CANCELLED' });
      throw new AppException({ status: 500, code: 'INTERNAL', message: 'deterministic failure' });
    });

    const result = await requestsService.approve(req.id);
    expect(result.status).toBe('CANCELLED');
    fileSpy.mockRestore();
  });

  it('approve deterministic failure rolls back when releasing reservation would violate invariant', async () => {
    await balancesRepository.save(
      balancesRepository.create({
        employeeId: 'ext-employee-123',
        locationId: 'ext-location-CHI',
        availableDays: 10,
        reservedDays: 0,
        lastSyncedAt: new Date(),
      }),
    );

    const requestRepo = dataSource.getRepository(TimeOffRequestEntity);
    const req = await requestRepo.save(
      requestRepo.create({
        employeeId: 'ext-employee-123',
        locationId: 'ext-location-CHI',
        requestedDays: 1,
        status: 'PENDING',
        idempotencyKey: 'idem-hcm-fail-rollback',
        hcmReferenceId: 'client-req-3',
        failureReason: null,
      }),
    );

    const fileSpy = jest.spyOn(mockHcmService, 'fileTimeOff').mockImplementation(async () => {
      throw new AppException({ status: 500, code: 'INTERNAL', message: 'deterministic failure' });
    });

    await expect(requestsService.approve(req.id)).rejects.toMatchObject({ code: 'INTERNAL' });
    fileSpy.mockRestore();
  });

  it('approve commits early in finalize if request already approved', async () => {
    await balancesRepository.save(
      balancesRepository.create({
        employeeId: 'ext-employee-123',
        locationId: 'ext-location-CHI',
        availableDays: 10,
        reservedDays: 1,
        lastSyncedAt: new Date(),
      }),
    );

    const requestRepo = dataSource.getRepository(TimeOffRequestEntity);
    const req = await requestRepo.save(
      requestRepo.create({
        employeeId: 'ext-employee-123',
        locationId: 'ext-location-CHI',
        requestedDays: 1,
        status: 'PENDING',
        idempotencyKey: 'idem-approved-between',
        hcmReferenceId: 'client-req-4',
        failureReason: null,
      }),
    );

    const fileSpy = jest.spyOn(mockHcmService, 'fileTimeOff').mockImplementation(async () => {
      await requestRepo.update({ id: req.id }, { status: 'APPROVED' });
      return { hcmReferenceId: 'already-approved' } as any;
    });

    const result = await requestsService.approve(req.id);
    expect(result.status).toBe('APPROVED');
    fileSpy.mockRestore();
  });

  it('reject on non-pending throws conflict', async () => {
    await balancesRepository.save(
      balancesRepository.create({
        employeeId: 'ext-employee-123',
        locationId: 'ext-location-CHI',
        availableDays: 10,
        reservedDays: 0,
        lastSyncedAt: new Date(),
      }),
    );

    const created = await requestsService.createPending({
      idempotencyKey: 'idem-reject-twice',
      dto: { employeeId: 'ext-employee-123', locationId: 'ext-location-CHI', requestedDays: 1 },
    });
    await requestsService.reject(created.id);
    await expect(requestsService.reject(created.id)).rejects.toMatchObject({ code: 'CONFLICT' });
  });

  it('approval is idempotent (second approve returns APPROVED without double-deduct)', async () => {
    await balancesRepository.save(
      balancesRepository.create({
        employeeId: 'ext-employee-123',
        locationId: 'ext-location-CHI',
        availableDays: 10,
        reservedDays: 0,
        lastSyncedAt: new Date(),
      }),
    );

    const created = await requestsService.createPending({
      idempotencyKey: 'idem-approve-idem',
      dto: { employeeId: 'ext-employee-123', locationId: 'ext-location-CHI', requestedDays: 2 },
    });

    const first = await requestsService.approve(created.id);
    expect(first.status).toBe('APPROVED');

    const second = await requestsService.approve(created.id);
    expect(second.status).toBe('APPROVED');

    const bal = await balancesRepository.findOne({ where: { employeeId: 'ext-employee-123', locationId: 'ext-location-CHI' } });
    expect(bal?.availableDays).toBe(8);
    expect(bal?.reservedDays).toBe(0);
  });

  it('approval on non-pending throws conflict', async () => {
    await balancesRepository.save(
      balancesRepository.create({
        employeeId: 'ext-employee-123',
        locationId: 'ext-location-CHI',
        availableDays: 10,
        reservedDays: 0,
        lastSyncedAt: new Date(),
      }),
    );

    const created = await requestsService.createPending({
      idempotencyKey: 'idem-nonpending',
      dto: { employeeId: 'ext-employee-123', locationId: 'ext-location-CHI', requestedDays: 1 },
    });

    await requestsService.reject(created.id);

    await expect(requestsService.approve(created.id)).rejects.toMatchObject({ code: 'CONFLICT' });
  });

  it('getById returns null when missing', async () => {
    const res = await requestsService.getById('missing');
    expect(res).toBeNull();
  });

  it('createPending rejects requestedDays <= 0', async () => {
    await expect(
      requestsService.createPending({
        idempotencyKey: 'idem-bad-days',
        dto: { employeeId: 'ext-employee-123', locationId: 'ext-location-CHI', requestedDays: 0 },
      }),
    ).rejects.toMatchObject({ code: 'INVALID_INPUT' });
  });

  // Note: UNIQUE-collision handling and SQLITE_BUSY retry behavior are covered in a separate unit
  // test suite with fully mocked repositories/query runners to avoid coupling to SQLite driver internals.

  it('approve throws INTERNAL if balance becomes inconsistent before finalize (reservedDays < requestedDays)', async () => {
    await balancesRepository.save(
      balancesRepository.create({
        employeeId: 'ext-employee-123',
        locationId: 'ext-location-CHI',
        availableDays: 10,
        reservedDays: 1,
        lastSyncedAt: new Date(),
      }),
    );

    const requestRepo = dataSource.getRepository(TimeOffRequestEntity);
    const req = await requestRepo.save(
      requestRepo.create({
        employeeId: 'ext-employee-123',
        locationId: 'ext-location-CHI',
        requestedDays: 1,
        status: 'PENDING',
        idempotencyKey: 'idem-finalize-invariant',
        hcmReferenceId: 'client-req-5',
        failureReason: null,
      }),
    );

    const balanceRepo = dataSource.getRepository(BalanceEntity);
    const fileSpy = jest.spyOn(mockHcmService, 'fileTimeOff').mockImplementation(async () => {
      await balanceRepo.update({ employeeId: 'ext-employee-123', locationId: 'ext-location-CHI' }, { reservedDays: 0 });
      return { hcmReferenceId: 'ok' } as any;
    });

    await expect(requestsService.approve(req.id)).rejects.toMatchObject({ code: 'INTERNAL' });
    fileSpy.mockRestore();
  });

  it('approve throws INTERNAL if availableDays becomes too low before finalize (availableDays < requestedDays)', async () => {
    await balancesRepository.save(
      balancesRepository.create({
        employeeId: 'ext-employee-123',
        locationId: 'ext-location-CHI',
        availableDays: 10,
        reservedDays: 1,
        lastSyncedAt: new Date(),
      }),
    );

    const requestRepo = dataSource.getRepository(TimeOffRequestEntity);
    const req = await requestRepo.save(
      requestRepo.create({
        employeeId: 'ext-employee-123',
        locationId: 'ext-location-CHI',
        requestedDays: 1,
        status: 'PENDING',
        idempotencyKey: 'idem-finalize-available',
        hcmReferenceId: 'client-req-6',
        failureReason: null,
      }),
    );

    const balanceRepo = dataSource.getRepository(BalanceEntity);
    const fileSpy = jest.spyOn(mockHcmService, 'fileTimeOff').mockImplementation(async () => {
      await balanceRepo.update({ employeeId: 'ext-employee-123', locationId: 'ext-location-CHI' }, { availableDays: 0 });
      return { hcmReferenceId: 'ok' } as any;
    });

    await expect(requestsService.approve(req.id)).rejects.toMatchObject({ code: 'INTERNAL' });
    fileSpy.mockRestore();
  });

  it('handles HCM timeout safely (approval does not mutate local state)', async () => {
    await balancesRepository.save(
      balancesRepository.create({
        employeeId: 'ext-employee-123',
        locationId: 'ext-location-CHI',
        availableDays: 10,
        reservedDays: 0,
        lastSyncedAt: new Date(),
      }),
    );

    const created = await requestsService.createPending({
      idempotencyKey: 'idem-hcm-timeout',
      dto: { employeeId: 'ext-employee-123', locationId: 'ext-location-CHI', requestedDays: 1 },
    });

    mockHcmService.setFailureSimulation({ mode: 'timeout', failNext: 1, delayMs: 1, errorStatus: 503, errorCode: 'HCM_UNAVAILABLE' });

    await expect(requestsService.approve(created.id)).rejects.toMatchObject({ code: 'HCM_UNAVAILABLE' });

    const bal = await balancesRepository.findOne({ where: { employeeId: 'ext-employee-123', locationId: 'ext-location-CHI' } });
    expect(bal?.reservedDays).toBe(1);
    expect(bal?.availableDays).toBe(10);
  });
});
