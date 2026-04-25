import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { BalanceEntity } from '../balances/entities/balance.entity';
import { HcmModule } from '../hcm/hcm.module';
import { BatchBalancesController } from './batch-balances.controller';
import { SyncController } from './sync.controller';
import { SyncService } from './sync.service';

@Module({
  imports: [HcmModule, TypeOrmModule.forFeature([BalanceEntity])],
  controllers: [SyncController, BatchBalancesController],
  providers: [SyncService],
  exports: [SyncService],
})
export class SyncModule {}
