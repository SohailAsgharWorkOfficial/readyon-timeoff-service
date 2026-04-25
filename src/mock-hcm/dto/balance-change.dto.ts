import { IsIn, IsInt, IsNumber, IsOptional, IsString, Min, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';
import type { AppErrorCode } from '../../common/app-exception';

const APP_ERROR_CODES: AppErrorCode[] = [
  'INVALID_INPUT',
  'NOT_FOUND',
  'CONFLICT',
  'DB_BUSY',
  'INTERNAL',
  'EMPLOYEE_NOT_FOUND',
  'LEAVE_TYPE_NOT_FOUND',
  'OVERLAPPING_REQUEST',
  'IDEMPOTENCY_KEY_REQUIRED',
  'IDEMPOTENCY_KEY_REUSE',
  'IDEMPOTENCY_IN_PROGRESS',
  'INSUFFICIENT_BALANCE',
  'HCM_UNAVAILABLE',
];

export class FailureSimulationDto {
  @IsOptional()
  @IsString()
  mode?: 'none' | 'timeout' | 'error';

  @IsOptional()
  @IsInt()
  @Min(0)
  delayMs?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  failNext?: number;

  @IsOptional()
  @IsInt()
  @Min(400)
  errorStatus?: number;

  @IsOptional()
  @IsString()
  @IsIn(APP_ERROR_CODES)
  errorCode?: AppErrorCode;
}

export class BalanceChangeDto {
  @IsString()
  employeeId!: string;

  @IsString()
  locationId!: string;

  @IsOptional()
  @IsNumber()
  deltaAvailableDays?: number;

  @IsOptional()
  @IsNumber()
  setAvailableDays?: number;

  @IsOptional()
  @IsNumber()
  deltaReservedDays?: number;

  @IsOptional()
  @IsNumber()
  setReservedDays?: number;

  @IsOptional()
  @ValidateNested()
  @Type(() => FailureSimulationDto)
  simulate?: FailureSimulationDto;
}
