import { DataSource } from 'typeorm';
import { RequestsService } from './requests.service';
import { MockHcmService } from '../mock-hcm/mock-hcm.service';
import { WriteLockService } from '../common/write-lock.service';

describe('RequestsService (sqlite safety branches)', () => {
  function createServiceWithMocks(params: {
    queryRunnerFactory: () => any;
    requestFindOne: jest.Mock;
  }) {
    const dataSource = {
      createQueryRunner: params.queryRunnerFactory,
    } as unknown as DataSource;

    const requestsRepository = {
      findOne: params.requestFindOne,
    } as any;

    const balancesRepository = {} as any;

    const hcm = new MockHcmService();
    hcm.reset();

    const writeLock = new WriteLockService();

    const svc = new RequestsService(dataSource, requestsRepository, balancesRepository, hcm, writeLock);
    return { svc, hcm, requestsRepository };
  }

  it('recovers when balance insert collides on UNIQUE (findOne after UNIQUE)', async () => {
    const requestFindOne = jest.fn().mockResolvedValue(null);

    const managerFindOne = jest
      .fn()
      // initial findOne(balance) => null
      .mockResolvedValueOnce(null)
      // after UNIQUE, fetch existing balance
      .mockResolvedValueOnce({ employeeId: 'ext-employee-123', locationId: 'ext-location-CHI', availableDays: 10, reservedDays: 0 });

    const managerSave = jest
      .fn()
      // balance insert throws UNIQUE
      .mockRejectedValueOnce(new Error('SQLITE_CONSTRAINT: UNIQUE'))
      // balance save after reserve
      .mockResolvedValueOnce(undefined)
      // request save returns
      .mockResolvedValueOnce({
        id: 'req-1',
        employeeId: 'ext-employee-123',
        locationId: 'ext-location-CHI',
        requestedDays: 1,
        status: 'PENDING',
        idempotencyKey: 'idem-unique-balance',
      });

    const queryRunnerFactory = () => ({
      connect: jest.fn(),
      startTransaction: jest.fn(),
      commitTransaction: jest.fn(),
      rollbackTransaction: jest.fn(),
      release: jest.fn(),
      manager: {
        findOne: managerFindOne,
        create: (_: any, obj: any) => obj,
        save: managerSave,
      },
    });

    const { svc } = createServiceWithMocks({ queryRunnerFactory, requestFindOne });
    const res = await (svc as any).createPendingUnsafe({
      idempotencyKey: 'idem-unique-balance',
      dto: { employeeId: 'ext-employee-123', locationId: 'ext-location-CHI', requestedDays: 1 },
    });

    expect(res.id).toBe('req-1');
  });

  it('replays when request insert collides on UNIQUE (employeeId + idempotencyKey)', async () => {
    const requestFindOne = jest
      .fn()
      // initial idempotency replay check
      .mockResolvedValueOnce(null)
      // replay after UNIQUE
      .mockResolvedValueOnce({ id: 'req-replay', employeeId: 'ext-employee-123', locationId: 'ext-location-CHI', requestedDays: 1, status: 'PENDING', idempotencyKey: 'idem-unique-request' });

    const queryRunnerFactory = () => ({
      connect: jest.fn(),
      startTransaction: jest.fn(),
      commitTransaction: jest.fn(),
      rollbackTransaction: jest.fn(),
      release: jest.fn(),
      manager: {
        findOne: jest.fn().mockResolvedValue({ employeeId: 'ext-employee-123', locationId: 'ext-location-CHI', availableDays: 10, reservedDays: 0 }),
        create: (_: any, obj: any) => obj,
        save: jest.fn().mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('SQLITE_CONSTRAINT: UNIQUE')),
      },
    });

    const { svc } = createServiceWithMocks({ queryRunnerFactory, requestFindOne });
    const res = await (svc as any).createPendingUnsafe({
      idempotencyKey: 'idem-unique-request',
      dto: { employeeId: 'ext-employee-123', locationId: 'ext-location-CHI', requestedDays: 1 },
    });

    expect(res.id).toBe('req-replay');
  });

  it('retries and eventually returns Database busy when SQLITE_BUSY persists', async () => {
    const requestFindOne = jest.fn().mockResolvedValue(null);
    let attempt = 0;

    const queryRunnerFactory = () => {
      attempt += 1;
      return {
        connect: jest.fn(),
        startTransaction: jest.fn(),
        commitTransaction: jest.fn(),
        rollbackTransaction: jest.fn(),
        release: jest.fn(),
        manager: {
          findOne: jest.fn().mockRejectedValue(new Error('SQLITE_BUSY: database is locked')),
          create: (_: any, obj: any) => obj,
          save: jest.fn(),
        },
      };
    };

    const { svc } = createServiceWithMocks({ queryRunnerFactory, requestFindOne });
    await expect(
      (svc as any).createPendingUnsafe({
        idempotencyKey: 'idem-busy',
        dto: { employeeId: 'ext-employee-123', locationId: 'ext-location-CHI', requestedDays: 1 },
      }),
    ).rejects.toMatchObject({ code: 'DB_BUSY' });

    expect(attempt).toBeGreaterThanOrEqual(3);
  });
});
