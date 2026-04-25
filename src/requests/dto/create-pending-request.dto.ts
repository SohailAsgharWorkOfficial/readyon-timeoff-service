import { IsNumber, IsString, Min } from 'class-validator';

export class CreatePendingTimeOffRequestDto {
  @IsString()
  employeeId!: string;

  @IsString()
  locationId!: string;

  @IsNumber()
  @Min(0.5)
  requestedDays!: number;
}

