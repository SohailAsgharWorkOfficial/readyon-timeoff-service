import { IsBoolean, IsNumber, IsString } from 'class-validator';

export class BalanceDto {
  @IsString()
  leaveTypeId!: string;

  @IsNumber()
  availableAmount!: number;

  @IsBoolean()
  stale!: boolean;
}

