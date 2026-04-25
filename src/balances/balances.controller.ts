import { Controller, Get, HttpStatus, Param } from '@nestjs/common';
import { BalancesService } from './balances.service';
import { MockHcmService } from '../mock-hcm/mock-hcm.service';
import { AppException } from '../common/app-exception';

@Controller('balances')
export class BalancesController {
  constructor(
    private readonly balancesService: BalancesService,
    private readonly mockHcmService: MockHcmService,
  ) {}

  @Get(':employeeId/:locationId')
  async get(@Param('employeeId') employeeId: string, @Param('locationId') locationId: string) {
    const local = await this.balancesService.getBalance(employeeId, locationId);

    let hcmVerified: { availableDays: number; reservedDays: number; verifiedAt: string } | null = null;
    let hcmError: { code: string; message: string } | null = null;
    try {
      await this.mockHcmService.maybeFail();
      const bal = this.mockHcmService.getMockBalance(employeeId, locationId);
      hcmVerified = {
        availableDays: bal.availableDays,
        reservedDays: bal.reservedDays,
        verifiedAt: new Date().toISOString(),
      };
    } catch (e: any) {
      // If mock HCM fails/unavailable, return local-only view with an error note.
      hcmError = { code: e?.code ?? 'HCM_UNAVAILABLE', message: e?.message ?? 'HCM unavailable' };
    }

    if (!local && !hcmVerified) {
      throw new AppException({ status: HttpStatus.NOT_FOUND, code: 'NOT_FOUND', message: 'Balance not found' });
    }

    return {
      employeeId,
      locationId,
      local: local
        ? {
            availableDays: local.availableDays,
            reservedDays: local.reservedDays,
            version: local.version,
            lastSyncedAt: local.lastSyncedAt ? local.lastSyncedAt.toISOString() : null,
          }
        : null,
      hcmVerified,
      hcmError,
    };
  }
}
