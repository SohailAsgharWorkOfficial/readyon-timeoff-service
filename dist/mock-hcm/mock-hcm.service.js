"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.MockHcmService = void 0;
const common_1 = require("@nestjs/common");
const crypto_1 = require("crypto");
const app_exception_1 = require("../common/app-exception");
function sleep(ms) {
    return new Promise((resolve) => {
        const handle = setTimeout(resolve, ms);
        handle.unref?.();
    });
}
function key(employeeId, locationId) {
    return `${employeeId}|${locationId}`;
}
let MockHcmService = class MockHcmService {
    employees = new Map();
    balances = new Map();
    filedRequests = new Map();
    failure = {
        mode: 'none',
        delayMs: 0,
        failNext: 0,
        errorStatus: 503,
        errorCode: 'HCM_UNAVAILABLE',
    };
    constructor() {
        this.reset();
    }
    reset() {
        this.employees = new Map([
            [
                'ext-employee-123',
                {
                    externalEmployeeId: 'ext-employee-123',
                    externalLocationId: 'ext-location-CHI',
                    status: 'ACTIVE',
                },
            ],
        ]);
        this.balances = new Map([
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
    setFailureSimulation(partial) {
        this.failure = { ...this.failure, ...partial };
        return this.failure;
    }
    async maybeFail() {
        if (this.failure.mode === 'none')
            return;
        if (this.failure.failNext <= 0)
            return;
        this.failure = { ...this.failure, failNext: this.failure.failNext - 1 };
        if (this.failure.delayMs > 0) {
            await sleep(this.failure.delayMs);
        }
        if (this.failure.mode === 'timeout') {
            throw new app_exception_1.AppException({
                status: common_1.HttpStatus.SERVICE_UNAVAILABLE,
                code: 'HCM_UNAVAILABLE',
                message: 'Simulated HCM timeout',
                details: { delayMs: this.failure.delayMs },
            });
        }
        throw new app_exception_1.AppException({
            status: this.failure.errorStatus,
            code: this.failure.errorCode || 'HCM_UNAVAILABLE',
            message: 'Simulated HCM failure',
            details: { errorStatus: this.failure.errorStatus },
        });
    }
    requireValidEmployeeLocation(employeeId, locationId) {
        const employee = this.employees.get(employeeId);
        if (!employee) {
            throw new app_exception_1.AppException({
                status: common_1.HttpStatus.NOT_FOUND,
                code: 'EMPLOYEE_NOT_FOUND',
                message: 'Employee not found',
            });
        }
        if (employee.externalLocationId !== locationId) {
            throw new app_exception_1.AppException({
                status: common_1.HttpStatus.NOT_FOUND,
                code: 'NOT_FOUND',
                message: 'Invalid employee/location combination',
                details: { employeeId, locationId },
            });
        }
        return employee;
    }
    getMockBalance(employeeId, locationId) {
        this.requireValidEmployeeLocation(employeeId, locationId);
        const bal = this.balances.get(key(employeeId, locationId));
        if (!bal) {
            throw new app_exception_1.AppException({
                status: common_1.HttpStatus.NOT_FOUND,
                code: 'NOT_FOUND',
                message: 'Balance not found',
            });
        }
        return bal;
    }
    applyBalanceChange(params) {
        const bal = this.getMockBalance(params.employeeId, params.locationId);
        const next = { ...bal };
        if (params.setAvailableDays !== undefined)
            next.availableDays = params.setAvailableDays;
        if (params.deltaAvailableDays !== undefined)
            next.availableDays += params.deltaAvailableDays;
        if (params.setReservedDays !== undefined)
            next.reservedDays = params.setReservedDays;
        if (params.deltaReservedDays !== undefined)
            next.reservedDays += params.deltaReservedDays;
        if (next.availableDays < 0 || next.reservedDays < 0) {
            throw new app_exception_1.AppException({
                status: common_1.HttpStatus.BAD_REQUEST,
                code: 'INVALID_INPUT',
                message: 'Balance values cannot be negative',
            });
        }
        this.balances.set(key(next.employeeId, next.locationId), next);
        return next;
    }
    async fileTimeOff(params) {
        await this.maybeFail();
        if (params.clientRequestId) {
            const prior = this.filedRequests.get(params.clientRequestId);
            if (prior) {
                if (prior.employeeId !== params.employeeId ||
                    prior.locationId !== params.locationId ||
                    prior.requestedDays !== params.requestedDays) {
                    throw new app_exception_1.AppException({
                        status: common_1.HttpStatus.CONFLICT,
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
            throw new app_exception_1.AppException({
                status: common_1.HttpStatus.BAD_REQUEST,
                code: 'INVALID_INPUT',
                message: 'requestedDays must be > 0',
            });
        }
        if (bal.availableDays < params.requestedDays) {
            throw new app_exception_1.AppException({
                status: common_1.HttpStatus.UNPROCESSABLE_ENTITY,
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
        const hcmReferenceId = params.clientRequestId ? `mock-hcm-${params.clientRequestId}` : `mock-hcm-${(0, crypto_1.randomUUID)()}`;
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
    async getEmployee(externalEmployeeId) {
        await this.maybeFail();
        return this.employees.get(externalEmployeeId) ?? null;
    }
    async listLeaveTypes() {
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
    async getBalances(externalEmployeeId) {
        await this.maybeFail();
        const employee = this.employees.get(externalEmployeeId);
        if (!employee)
            return [];
        const bal = this.balances.get(key(externalEmployeeId, employee.externalLocationId));
        if (!bal)
            return [];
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
    async validateTimeOffRequest(input) {
        await this.maybeFail();
        try {
            this.requireValidEmployeeLocation(input.externalEmployeeId, input.externalLocationId);
        }
        catch {
            return { ok: false, reason: 'INVALID_DIMENSION' };
        }
        const bal = this.balances.get(key(input.externalEmployeeId, input.externalLocationId));
        if (!bal)
            return { ok: false, reason: 'INSUFFICIENT_BALANCE' };
        if (bal.availableDays < input.amount)
            return { ok: false, reason: 'INSUFFICIENT_BALANCE' };
        return { ok: true, hcmReference: `mock-hcm-validate-${(0, crypto_1.randomUUID)()}` };
    }
};
exports.MockHcmService = MockHcmService;
exports.MockHcmService = MockHcmService = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [])
], MockHcmService);
