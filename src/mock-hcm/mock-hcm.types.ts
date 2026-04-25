import type { AppErrorCode } from '../common/app-exception';

export interface MockBalance {
  employeeId: string;
  locationId: string;
  availableDays: number;
  reservedDays: number;
}

export interface FailureSimulation {
  mode: 'none' | 'timeout' | 'error';
  delayMs: number;
  failNext: number; // applies to the next N requests
  errorStatus: number;
  errorCode: AppErrorCode;
}
