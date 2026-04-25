import { Inject, Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { HCM_CLIENT } from '../hcm/hcm.constants';
import { HcmClient } from '../hcm/hcm.types';
import { BalanceEntity } from '../balances/entities/balance.entity';
import { AppException } from '../common/app-exception';
import { WriteLockService } from '../common/write-lock.service';

@Injectable()
export class SyncService {
  private readonly logger = new Logger(SyncService.name);

  constructor(
    @Inject(HCM_CLIENT) private readonly hcmClient: HcmClient,
    @InjectRepository(BalanceEntity) private readonly balancesRepository: Repository<BalanceEntity>,
    private readonly writeLock: WriteLockService,
  ) {}

  async syncEmployeeBalances(externalEmployeeId: string): Promise<{ updated: number }> {
    const balances = await this.hcmClient.getBalances(externalEmployeeId);
    for (const b of balances) {
      const existing = await this.balancesRepository.findOne({
        where: { employeeId: b.externalEmployeeId, locationId: b.externalLocationId },
      });
      const reservedDays = existing?.reservedDays ?? 0;

      await this.balancesRepository.upsert(
        {
          employeeId: b.externalEmployeeId,
          locationId: b.externalLocationId,
          availableDays: b.availableAmount,
          reservedDays,
          lastSyncedAt: new Date(b.asOf),
        },
        ['employeeId', 'locationId'],
      );
    }

    this.logger.log(`Synced balances for ${externalEmployeeId} (${balances.length})`);
    return { updated: balances.length };
  }

  async applyBatchBalanceUpdates(
    updates: Array<{ employeeId: string; locationId: string; availableDays: number; lastSyncedAt?: string }>,
  ): Promise<{ updated: number }> {
    return this.writeLock.runExclusive(async () => {
      for (const u of updates) {
        const existing = await this.balancesRepository.findOne({
          where: { employeeId: u.employeeId, locationId: u.locationId },
        });
        const reservedDays = existing?.reservedDays ?? 0;
        if (u.availableDays < reservedDays) {
          throw new AppException({
            status: 409,
            code: 'CONFLICT',
            message: 'Batch update would violate invariant: availableDays < reservedDays',
            details: { employeeId: u.employeeId, locationId: u.locationId, availableDays: u.availableDays, reservedDays },
          });
        }
        await this.balancesRepository.upsert(
          {
            employeeId: u.employeeId,
            locationId: u.locationId,
            availableDays: u.availableDays,
            reservedDays,
            lastSyncedAt: u.lastSyncedAt ? new Date(u.lastSyncedAt) : new Date(),
          },
          ['employeeId', 'locationId'],
        );
      }
      return { updated: updates.length };
    });
  }
}
