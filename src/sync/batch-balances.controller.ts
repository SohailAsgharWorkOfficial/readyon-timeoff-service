import { Body, Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { Type } from 'class-transformer';
import { IsArray, IsISO8601, IsNumber, IsOptional, IsString, Min, ValidateNested } from 'class-validator';
import { SyncService } from './sync.service';

class BatchBalanceUpdateDto {
  @IsString()
  employeeId!: string;

  @IsString()
  locationId!: string;

  @IsNumber()
  @Min(0)
  availableDays!: number;

  @IsOptional()
  @IsISO8601()
  lastSyncedAt?: string;
}

class BatchBalancesDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => BatchBalanceUpdateDto)
  balances!: BatchBalanceUpdateDto[];
}

@Controller('sync/hcm')
export class BatchBalancesController {
  constructor(private readonly syncService: SyncService) {}

  @Post('batch-balances')
  @HttpCode(HttpStatus.ACCEPTED)
  async batch(@Body() body: BatchBalancesDto) {
    const result = await this.syncService.applyBatchBalanceUpdates(body.balances);
    return { status: 'accepted', updated: result.updated };
  }
}

