import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { BalanceEntity } from './entities/balance.entity';

@Injectable()
export class BalancesService {
  constructor(
    @InjectRepository(BalanceEntity)
    private readonly balancesRepository: Repository<BalanceEntity>,
  ) {}

  async getBalance(employeeId: string, locationId: string): Promise<BalanceEntity | null> {
    return this.balancesRepository.findOne({ where: { employeeId, locationId } });
  }

  async upsertBalance(input: Partial<BalanceEntity> & { employeeId: string; locationId: string }): Promise<void> {
    await this.balancesRepository.upsert(
      {
        employeeId: input.employeeId,
        locationId: input.locationId,
        availableDays: input.availableDays ?? 0,
        reservedDays: input.reservedDays ?? 0,
        lastSyncedAt: input.lastSyncedAt ?? null,
      },
      ['employeeId', 'locationId'],
    );
  }
}
