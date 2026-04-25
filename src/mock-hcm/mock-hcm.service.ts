import { HttpStatus, Injectable } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { AppException } from '../common/app-exception';
import {
  HcmBalance,
  HcmClient,
  HcmEmployee,
  HcmLeaveType,
  HcmValidateTimeOffRequestInput,
  HcmValidateTimeOffRequestResult,
} from '../hcm/hcm.types';
import { FailureSimulation, MockBalance } from './mock-hcm.types';

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    const handle = setTimeout(resolve, ms);
    handle.unref?.();
  });
}

function key(employeeId: string, locationId: string): string {
  return `${employeeId}|${locationId}`;
}

@Injectable()
export class MockHcmService implements HcmClient {
  private employees = new Map<string, HcmEmployee>();
  private balances = new Map<string, MockBalance>();
  private filedRequests = new Map<string, { hcmReferenceId: string; employeeId: string; locationId: string; requestedDays: number }>();
  private failure: FailureSimulation = {
    mode: 'none',
    delayMs: 0,
    failNext: 0,
    errorStatus: 503,
    errorCode: 'HCM_UNAVAILABLE',
  };

  constructor() {
    this.reset();
  }

  reset(): void {
    this.employees = new Map<string, HcmEmployee>([
      [
        'ext-employee-123',
        {
          externalEmployeeId: 'ext-employee-123',
          externalLocationId: 'ext-location-CHI',
          status: 'ACTIVE',
        },
      ],
    ]);

    this.balances = new Map<string, MockBalance>([
      [
        key('ext-employee-123', 'ext-location-CHI'),
        {
          employeeId: 'ext-employee-123',
          locationId: 'ext-location-CHI',
          availableDays: 10,
          reservedDays: 0,
        },
      ],
    ]);

    this.filedRequests = new Map();

    this.failure = {
      mode: 'none',
      delayMs: 0,
      failNext: 0,
      errorStatus: 503,
      errorCode: 'HCM_UNAVAILABLE',
    };
  }

  setFailureSimulation(partial: Partial<FailureSimulation>): FailureSimulation {
    this.failure = { ...this.failure, ...partial };
    return this.failure;
  }

  async maybeFail(): Promise<void> {
    if (this.failure.mode === 'none') return;
    if (this.failure.failNext <= 0) return;

    this.failure = { ...this.failure, failNext: this.failure.failNext - 1 };

    if (this.failure.delayMs > 0) {
      await sleep(this.failure.delayMs);
    }

    if (this.failure.mode === 'timeout') {
      throw new AppException({
        status: HttpStatus.SERVICE_UNAVAILABLE,
        code: 'HCM_UNAVAILABLE',
        message: 'Simulated HCM timeout',
        details: { delayMs: this.failure.delayMs },
      });
    }

    throw new AppException({
      status: this.failure.errorStatus as HttpStatus,
      code: this.failure.errorCode || 'HCM_UNAVAILABLE',
      message: 'Simulated HCM failure',
      details: { errorStatus: this.failure.errorStatus },
    });
  }

  private requireValidEmployeeLocation(employeeId: string, locationId: string): HcmEmployee {
    const employee = this.employees.get(employeeId);
    if (!employee) {
      throw new AppException({
        status: HttpStatus.NOT_FOUND,
        code: 'EMPLOYEE_NOT_FOUND',
        message: 'Employee not found',
      });
    }
    if (employee.externalLocationId !== locationId) {
      throw new AppException({
        status: HttpStatus.NOT_FOUND,
        code: 'NOT_FOUND',
        message: 'Invalid employee/location combination',
        details: { employeeId, locationId },
      });
    }
    return employee;
  }

  getMockBalance(employeeId: string, locationId: string): MockBalance {
    this.requireValidEmployeeLocation(employeeId, locationId);
    const bal = this.balances.get(key(employeeId, locationId));
    if (!bal) {
      throw new AppException({
        status: HttpStatus.NOT_FOUND,
        code: 'NOT_FOUND',
        message: 'Balance not found',
      });
    }
    return bal;
  }

  applyBalanceChange(params: {
    employeeId: string;
    locationId: string;
    deltaAvailableDays?: number;
    setAvailableDays?: number;
    deltaReservedDays?: number;
    setReservedDays?: number;
  }): MockBalance {
    const bal = this.getMockBalance(params.employeeId, params.locationId);
    const next: MockBalance = { ...bal };

    if (params.setAvailableDays !== undefined) next.availableDays = params.setAvailableDays;
    if (params.deltaAvailableDays !== undefined) next.availableDays += params.deltaAvailableDays;
    if (params.setReservedDays !== undefined) next.reservedDays = params.setReservedDays;
    if (params.deltaReservedDays !== undefined) next.reservedDays += params.deltaReservedDays;

    if (next.availableDays < 0 || next.reservedDays < 0) {
      throw new AppException({
        status: HttpStatus.BAD_REQUEST,
        code: 'INVALID_INPUT',
        message: 'Balance values cannot be negative',
      });
    }

    this.balances.set(key(next.employeeId, next.locationId), next);
    return next;
  }

  async fileTimeOff(params: {
    employeeId: string;
    locationId: string;
    requestedDays: number;
    clientRequestId?: string;
  }): Promise<{ hcmReferenceId: string; balance: MockBalance }> {
    await this.maybeFail();

    if (params.clientRequestId) {
      const prior = this.filedRequests.get(params.clientRequestId);
      if (prior) {
        if (
          prior.employeeId !== params.employeeId ||
          prior.locationId !== params.locationId ||
          prior.requestedDays !== params.requestedDays
        ) {
          throw new AppException({
            status: HttpStatus.CONFLICT,
            code: 'CONFLICT',
            message: 'clientRequestId reused with a different payload',
          });
        }
        const current = this.getMockBalance(params.employeeId, params.locationId);
        return { hcmReferenceId: prior.hcmReferenceId, balance: current };
      }
    }

    const bal = this.getMockBalance(params.employeeId, params.locationId);
    if (params.requestedDays <= 0) {
      throw new AppException({
        status: HttpStatus.BAD_REQUEST,
        code: 'INVALID_INPUT',
        message: 'requestedDays must be > 0',
      });
    }

    if (bal.availableDays < params.requestedDays) {
      throw new AppException({
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        code: 'INSUFFICIENT_BALANCE',
        message: 'Insufficient balance',
        details: {
          availableDays: bal.availableDays,
          requestedDays: params.requestedDays,
        },
      });
    }

    const updated = this.applyBalanceChange({
      employeeId: params.employeeId,
      locationId: params.locationId,
      deltaAvailableDays: -params.requestedDays,
      deltaReservedDays: params.requestedDays,
    });

    const hcmReferenceId = params.clientRequestId ? `mock-hcm-${params.clientRequestId}` : `mock-hcm-${randomUUID()}`;
    if (params.clientRequestId) {
      this.filedRequests.set(params.clientRequestId, {
        hcmReferenceId,
        employeeId: params.employeeId,
        locationId: params.locationId,
        requestedDays: params.requestedDays,
      });
    }
    return { hcmReferenceId, balance: updated };
  }

  // HcmClient implementation (used by the ReadyOn service)
  async getEmployee(externalEmployeeId: string): Promise<HcmEmployee | null> {
    await this.maybeFail();
    return this.employees.get(externalEmployeeId) ?? null;
  }

  async listLeaveTypes(): Promise<HcmLeaveType[]> {
    await this.maybeFail();
    return [
      {
        externalLeaveTypeId: 'ext-leave-type-VAC',
        code: 'VACATION',
        name: 'Vacation',
        unit: 'DAYS',
      },
    ];
  }

  async getBalances(externalEmployeeId: string): Promise<HcmBalance[]> {
    await this.maybeFail();
    const employee = this.employees.get(externalEmployeeId);
    if (!employee) return [];

    const bal = this.balances.get(key(externalEmployeeId, employee.externalLocationId));
    if (!bal) return [];

    return [
      {
        externalEmployeeId,
        externalLocationId: employee.externalLocationId,
        externalLeaveTypeId: 'ext-leave-type-VAC',
        availableAmount: bal.availableDays,
        asOf: new Date().toISOString(),
      },
    ];
  }

  async validateTimeOffRequest(input: HcmValidateTimeOffRequestInput): Promise<HcmValidateTimeOffRequestResult> {
    await this.maybeFail();

    try {
      this.requireValidEmployeeLocation(input.externalEmployeeId, input.externalLocationId);
    } catch {
      return { ok: false, reason: 'INVALID_DIMENSION' };
    }

    const bal = this.balances.get(key(input.externalEmployeeId, input.externalLocationId));
    if (!bal) return { ok: false, reason: 'INSUFFICIENT_BALANCE' };

    if (bal.availableDays < input.amount) return { ok: false, reason: 'INSUFFICIENT_BALANCE' };
    return { ok: true, hcmReference: `mock-hcm-validate-${randomUUID()}` };
  }
}
