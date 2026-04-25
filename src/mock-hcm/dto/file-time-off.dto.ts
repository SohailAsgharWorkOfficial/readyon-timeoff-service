import { IsNumber, IsOptional, IsString, Min } from 'class-validator';

export class FileTimeOffDto {
  @IsString()
  employeeId!: string;

  @IsString()
  locationId!: string;

  @IsNumber()
  @Min(0.5)
  requestedDays!: number;

  @IsOptional()
  @IsString()
  clientRequestId?: string;
}
