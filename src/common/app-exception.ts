import { HttpException, HttpStatus } from '@nestjs/common';

export type AppErrorCode =
  | 'INVALID_INPUT'
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'DB_BUSY'
  | 'INTERNAL'
  | 'EMPLOYEE_NOT_FOUND'
  | 'LEAVE_TYPE_NOT_FOUND'
  | 'OVERLAPPING_REQUEST'
  | 'IDEMPOTENCY_KEY_REQUIRED'
  | 'IDEMPOTENCY_KEY_REUSE'
  | 'IDEMPOTENCY_IN_PROGRESS'
  | 'INSUFFICIENT_BALANCE'
  | 'HCM_UNAVAILABLE';

export class AppException extends HttpException {
  public readonly code: AppErrorCode;
  public readonly details?: Record<string, unknown>;

  constructor(params: { status: HttpStatus; code: AppErrorCode; message: string; details?: Record<string, unknown> }) {
    super(params.message, params.status);
    this.code = params.code;
    this.details = params.details;
  }
}
