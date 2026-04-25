export type ExternalEmployeeId = string;
export type ExternalLocationId = string;
export type ExternalLeaveTypeId = string;

export interface HcmEmployee {
  externalEmployeeId: ExternalEmployeeId;
  externalLocationId: ExternalLocationId;
  status: 'ACTIVE' | 'INACTIVE';
}

export interface HcmLeaveType {
  externalLeaveTypeId: ExternalLeaveTypeId;
  code: string;
  name: string;
  unit: 'DAYS';
}

export interface HcmBalance {
  externalEmployeeId: ExternalEmployeeId;
  externalLocationId: ExternalLocationId;
  externalLeaveTypeId: ExternalLeaveTypeId;
  availableAmount: number;
  asOf: string;
}

export interface HcmValidateTimeOffRequestInput {
  externalEmployeeId: ExternalEmployeeId;
  externalLocationId: ExternalLocationId;
  externalLeaveTypeId: ExternalLeaveTypeId;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  amount: number;
}

export type HcmValidateTimeOffRequestResult =
  | { ok: true; hcmReference?: string }
  | { ok: false; reason: 'INSUFFICIENT_BALANCE' | 'INVALID_DIMENSION' };

export interface HcmClient {
  getEmployee(externalEmployeeId: ExternalEmployeeId): Promise<HcmEmployee | null>;
  listLeaveTypes(): Promise<HcmLeaveType[]>;
  getBalances(externalEmployeeId: ExternalEmployeeId): Promise<HcmBalance[]>;
  validateTimeOffRequest(input: HcmValidateTimeOffRequestInput): Promise<HcmValidateTimeOffRequestResult>;
}

