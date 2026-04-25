"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.FakeHcmClient = void 0;
function daysInclusive(startDate, endDate) {
    const start = new Date(`${startDate}T00:00:00Z`);
    const end = new Date(`${endDate}T00:00:00Z`);
    const msPerDay = 24 * 60 * 60 * 1000;
    const diff = Math.round((end.getTime() - start.getTime()) / msPerDay);
    return diff + 1;
}
class FakeHcmClient {
    employees = new Map([
        [
            'ext-employee-123',
            {
                externalEmployeeId: 'ext-employee-123',
                externalLocationId: 'ext-location-CHI',
                status: 'ACTIVE',
            },
        ],
    ]);
    leaveTypes = [
        {
            externalLeaveTypeId: 'ext-leave-type-VAC',
            code: 'VACATION',
            name: 'Vacation',
            unit: 'DAYS',
        },
    ];
    balances = new Map([
        [
            'ext-employee-123|ext-location-CHI|ext-leave-type-VAC',
            {
                externalEmployeeId: 'ext-employee-123',
                externalLocationId: 'ext-location-CHI',
                externalLeaveTypeId: 'ext-leave-type-VAC',
                availableAmount: 10,
                asOf: new Date().toISOString(),
            },
        ],
    ]);
    async getEmployee(externalEmployeeId) {
        return this.employees.get(externalEmployeeId) ?? null;
    }
    async listLeaveTypes() {
        return [...this.leaveTypes];
    }
    async getBalances(externalEmployeeId) {
        return [...this.balances.values()].filter((b) => b.externalEmployeeId === externalEmployeeId);
    }
    async validateTimeOffRequest(input) {
        const employee = await this.getEmployee(input.externalEmployeeId);
        const leaveType = this.leaveTypes.find((lt) => lt.externalLeaveTypeId === input.externalLeaveTypeId);
        if (!employee || !leaveType || employee.externalLocationId !== input.externalLocationId) {
            return { ok: false, reason: 'INVALID_DIMENSION' };
        }
        const amount = input.amount ?? daysInclusive(input.startDate, input.endDate);
        const key = `${input.externalEmployeeId}|${input.externalLocationId}|${input.externalLeaveTypeId}`;
        const bal = this.balances.get(key);
        if (!bal || bal.availableAmount < amount) {
            return { ok: false, reason: 'INSUFFICIENT_BALANCE' };
        }
        return { ok: true, hcmReference: `hcm-${Date.now()}` };
    }
}
exports.FakeHcmClient = FakeHcmClient;
