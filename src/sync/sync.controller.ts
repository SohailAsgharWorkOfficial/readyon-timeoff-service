import { Body, Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { IsNotEmpty, IsString } from 'class-validator';
import { SyncService } from './sync.service';

class SyncEmployeeBalancesDto {
  @IsString()
  @IsNotEmpty()
  employeeId!: string;
}

@Controller('admin/hcm')
export class SyncController {
  constructor(private readonly syncService: SyncService) {}

  @Post('sync')
  @HttpCode(HttpStatus.ACCEPTED)
  async triggerSync(@Body() body: SyncEmployeeBalancesDto) {
    const result = await this.syncService.syncEmployeeBalances(body.employeeId);
    return {
      status: 'accepted',
      updated: result.updated,
    };
  }
}

