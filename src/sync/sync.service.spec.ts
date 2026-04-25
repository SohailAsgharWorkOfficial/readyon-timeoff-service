import { Test, TestingModule } from '@nestjs/testing';
import { TypeOrmModule, getRepositoryToken } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { BalanceEntity } from '../balances/entities/balance.entity';
import { HCM_CLIENT } from '../hcm/hcm.constants';
import { MockHcmService } from '../mock-hcm/mock-hcm.service';
import { SyncService } from './sync.service';
import { WriteLockService } from '../common/write-lock.service';

describe('SyncService', () => {
  let moduleRef: TestingModule;
  let dataSource: DataSource;
  let syncService: SyncService;
  let balancesRepository: Repository<BalanceEntity>;

  beforeAll(async () => {
    moduleRef = await Test.createTestingModule({
      imports: [
        TypeOrmModule.forRoot({
          type: 'sqlite',
          database: ':memory:',
          synchronize: true,
          entities: [BalanceEntity],
        }),
        TypeOrmModule.forFeature([BalanceEntity]),
      ],
      providers: [
        SyncService,
        MockHcmService,
        WriteLockService,
        {
          provide: HCM_CLIENT,
          useExisting: MockHcmService,
        },
      ],
    }).compile();

    dataSource = moduleRef.get(DataSource);
    syncService = moduleRef.get(SyncService);
    balancesRepository = moduleRef.get(getRepositoryToken(BalanceEntity));
  });

  beforeEach(async () => {
    await dataSource.synchronize(true);
  });

  afterAll(async () => {
    await dataSource.destroy();
    await moduleRef.close();
  });

  it('10. balance batch sync updates balances', async () => {
    const first = await syncService.applyBatchBalanceUpdates([
      { employeeId: 'ext-employee-123', locationId: 'ext-location-CHI', availableDays: 10, lastSyncedAt: new Date().toISOString() },
    ]);
    expect(first.updated).toBe(1);

    let bal = await balancesRepository.findOne({ where: { employeeId: 'ext-employee-123', locationId: 'ext-location-CHI' } });
    expect(bal?.availableDays).toBe(10);
    expect(bal?.reservedDays).toBe(0);

    // Preserve reservedDays across batch updates.
    bal!.reservedDays = 2;
    await balancesRepository.save(bal!);

    const second = await syncService.applyBatchBalanceUpdates([
      { employeeId: 'ext-employee-123', locationId: 'ext-location-CHI', availableDays: 20 },
    ]);
    expect(second.updated).toBe(1);

    bal = await balancesRepository.findOne({ where: { employeeId: 'ext-employee-123', locationId: 'ext-location-CHI' } });
    expect(bal?.availableDays).toBe(20);
    expect(bal?.reservedDays).toBe(2);
  });

  it('syncEmployeeBalances pulls from HCM and upserts local balances preserving reservedDays', async () => {
    // Seed existing with reservedDays.
    await balancesRepository.save(
      balancesRepository.create({
        employeeId: 'ext-employee-123',
        locationId: 'ext-location-CHI',
        availableDays: 10,
        reservedDays: 2,
        lastSyncedAt: new Date(),
      }),
    );

    // Access the mock via the injected HCM client; default mock has a balance row for ext-employee-123/ext-location-CHI.
    const result = await syncService.syncEmployeeBalances('ext-employee-123');
    expect(result.updated).toBeGreaterThanOrEqual(1);

    const bal = await balancesRepository.findOne({ where: { employeeId: 'ext-employee-123', locationId: 'ext-location-CHI' } });
    expect(bal?.availableDays).toBe(10);
    expect(bal?.reservedDays).toBe(2);
  });

  it('rejects batch update that would violate invariant (availableDays < reservedDays)', async () => {
    const bal = await balancesRepository.save(
      balancesRepository.create({
        employeeId: 'ext-employee-123',
        locationId: 'ext-location-CHI',
        availableDays: 10,
        reservedDays: 9,
        lastSyncedAt: new Date(),
      }),
    );
    expect(bal.availableDays - bal.reservedDays).toBeGreaterThanOrEqual(0);

    await expect(
      syncService.applyBatchBalanceUpdates([{ employeeId: 'ext-employee-123', locationId: 'ext-location-CHI', availableDays: 1 }]),
    ).rejects.toMatchObject({ code: 'CONFLICT' });
  });
});
