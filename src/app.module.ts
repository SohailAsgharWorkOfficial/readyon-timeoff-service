import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { buildTypeOrmOptions } from './config/typeorm.options';
import { BalancesModule } from './balances/balances.module';
import { HcmModule } from './hcm/hcm.module';
import { RequestsModule } from './requests/requests.module';
import { SyncModule } from './sync/sync.module';
import { TimeOffModule } from './time-off/time-off.module';
import { CommonModule } from './common/common.module';

@Module({
  imports: [
    TypeOrmModule.forRootAsync({
      useFactory: () => buildTypeOrmOptions(),
    }),
    CommonModule,
    HcmModule,
    BalancesModule,
    RequestsModule,
    SyncModule,
    TimeOffModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
