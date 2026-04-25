import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { HcmModule } from '../hcm/hcm.module';
import { BalancesModule } from '../balances/balances.module';
import { MockHcmModule } from '../mock-hcm/mock-hcm.module';
import { RequestsController } from './requests.controller';
import { RequestsService } from './requests.service';
import { TimeOffRequestEntity } from './entities/time-off-request.entity';

@Module({
  imports: [TypeOrmModule.forFeature([TimeOffRequestEntity]), HcmModule, MockHcmModule, BalancesModule],
  controllers: [RequestsController],
  providers: [RequestsService],
  exports: [RequestsService],
})
export class RequestsModule {}
