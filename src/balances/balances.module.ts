import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { MockHcmModule } from '../mock-hcm/mock-hcm.module';
import { BalancesController } from './balances.controller';
import { BalancesService } from './balances.service';
import { BalanceEntity } from './entities/balance.entity';

@Module({
  imports: [TypeOrmModule.forFeature([BalanceEntity]), MockHcmModule],
  controllers: [BalancesController],
  providers: [BalancesService],
  exports: [BalancesService, TypeOrmModule],
})
export class BalancesModule {}
