import { Test, TestingModule } from '@nestjs/testing';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { BalanceEntity } from './entities/balance.entity';
import { BalancesService } from './balances.service';

describe('BalancesService', () => {
  let moduleRef: TestingModule;
  let dataSource: DataSource;
  let service: BalancesService;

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
      providers: [BalancesService],
    }).compile();

    dataSource = moduleRef.get(DataSource);
    service = moduleRef.get(BalancesService);
  });

  beforeEach(async () => {
    await dataSource.synchronize(true);
  });

  afterAll(async () => {
    await dataSource.destroy();
    await moduleRef.close();
  });

  it('upserts and reads balance by employee/location', async () => {
    await service.upsertBalance({
      employeeId: 'e1',
      locationId: 'l1',
      availableDays: 5,
      reservedDays: 1,
      lastSyncedAt: new Date(),
    });

    const bal = await service.getBalance('e1', 'l1');
    expect(bal).toBeTruthy();
    expect(bal?.availableDays).toBe(5);
    expect(bal?.reservedDays).toBe(1);
  });

  it('defaults optional upsert fields to safe values', async () => {
    await service.upsertBalance({
      employeeId: 'e2',
      locationId: 'l2',
    });

    const bal = await service.getBalance('e2', 'l2');
    expect(bal).toBeTruthy();
    expect(bal?.availableDays).toBe(0);
    expect(bal?.reservedDays).toBe(0);
    expect(bal?.lastSyncedAt).toBeNull();
  });
});
