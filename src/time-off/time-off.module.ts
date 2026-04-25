import { Module } from '@nestjs/common';
import { BalancesModule } from '../balances/balances.module';
import { RequestsModule } from '../requests/requests.module';
import { SyncModule } from '../sync/sync.module';

@Module({
  imports: [RequestsModule, BalancesModule, SyncModule],
})
export class TimeOffModule {}

