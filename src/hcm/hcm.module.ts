import { Module } from '@nestjs/common';
import { HCM_CLIENT } from './hcm.constants';
import { MockHcmModule } from '../mock-hcm/mock-hcm.module';
import { MockHcmService } from '../mock-hcm/mock-hcm.service';

@Module({
  imports: [MockHcmModule],
  providers: [
    {
      provide: HCM_CLIENT,
      useExisting: MockHcmService,
    },
  ],
  exports: [HCM_CLIENT],
})
export class HcmModule {}
