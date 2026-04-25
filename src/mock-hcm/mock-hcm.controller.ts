import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { BalanceChangeDto } from './dto/balance-change.dto';
import { FileTimeOffDto } from './dto/file-time-off.dto';
import { MockHcmService } from './mock-hcm.service';

@Controller('mock-hcm')
export class MockHcmController {
  constructor(private readonly mockHcmService: MockHcmService) {}

  @Get('balances/:employeeId/:locationId')
  async getBalances(@Param('employeeId') employeeId: string, @Param('locationId') locationId: string) {
    await this.mockHcmService.maybeFail();
    const bal = this.mockHcmService.getMockBalance(employeeId, locationId);
    return {
      employeeId: bal.employeeId,
      locationId: bal.locationId,
      availableDays: bal.availableDays,
      reservedDays: bal.reservedDays,
    };
  }

  @Post('file-time-off')
  async fileTimeOff(@Body() body: FileTimeOffDto) {
    const result = await this.mockHcmService.fileTimeOff({
      employeeId: body.employeeId,
      locationId: body.locationId,
      requestedDays: body.requestedDays,
      clientRequestId: body.clientRequestId,
    });
    return {
      hcmReferenceId: result.hcmReferenceId,
      balance: result.balance,
    };
  }

  @Post('balance-change')
  async balanceChange(@Body() body: BalanceChangeDto) {
    if (body.simulate) {
      this.mockHcmService.setFailureSimulation({
        mode: body.simulate.mode ?? undefined,
        delayMs: body.simulate.delayMs ?? undefined,
        failNext: body.simulate.failNext ?? undefined,
        errorStatus: body.simulate.errorStatus ?? undefined,
        errorCode: body.simulate.errorCode ?? undefined,
      });
    }

    const updated = this.mockHcmService.applyBalanceChange({
      employeeId: body.employeeId,
      locationId: body.locationId,
      deltaAvailableDays: body.deltaAvailableDays,
      setAvailableDays: body.setAvailableDays,
      deltaReservedDays: body.deltaReservedDays,
      setReservedDays: body.setReservedDays,
    });
    return { balance: updated };
  }

  @Post('reset')
  async reset() {
    this.mockHcmService.reset();
    return { status: 'ok' };
  }
}
