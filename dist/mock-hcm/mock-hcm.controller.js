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
var __param = (this && this.__param) || function (paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.MockHcmController = void 0;
const common_1 = require("@nestjs/common");
const balance_change_dto_1 = require("./dto/balance-change.dto");
const file_time_off_dto_1 = require("./dto/file-time-off.dto");
const mock_hcm_service_1 = require("./mock-hcm.service");
let MockHcmController = class MockHcmController {
    mockHcmService;
    constructor(mockHcmService) {
        this.mockHcmService = mockHcmService;
    }
    async getBalances(employeeId, locationId) {
        await this.mockHcmService.maybeFail();
        const bal = this.mockHcmService.getMockBalance(employeeId, locationId);
        return {
            employeeId: bal.employeeId,
            locationId: bal.locationId,
            availableDays: bal.availableDays,
            reservedDays: bal.reservedDays,
        };
    }
    async fileTimeOff(body) {
        const result = await this.mockHcmService.fileTimeOff({
            employeeId: body.employeeId,
            locationId: body.locationId,
            requestedDays: body.requestedDays,
            clientRequestId: body.clientRequestId,
        });
        return {
            hcmReferenceId: result.hcmReferenceId,
            balance: result.balance,
        };
    }
    async balanceChange(body) {
        if (body.simulate) {
            this.mockHcmService.setFailureSimulation({
                mode: body.simulate.mode ?? undefined,
                delayMs: body.simulate.delayMs ?? undefined,
                failNext: body.simulate.failNext ?? undefined,
                errorStatus: body.simulate.errorStatus ?? undefined,
                errorCode: body.simulate.errorCode ?? undefined,
            });
        }
        const updated = this.mockHcmService.applyBalanceChange({
            employeeId: body.employeeId,
            locationId: body.locationId,
            deltaAvailableDays: body.deltaAvailableDays,
            setAvailableDays: body.setAvailableDays,
            deltaReservedDays: body.deltaReservedDays,
            setReservedDays: body.setReservedDays,
        });
        return { balance: updated };
    }
    async reset() {
        this.mockHcmService.reset();
        return { status: 'ok' };
    }
};
exports.MockHcmController = MockHcmController;
__decorate([
    (0, common_1.Get)('balances/:employeeId/:locationId'),
    __param(0, (0, common_1.Param)('employeeId')),
    __param(1, (0, common_1.Param)('locationId')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, String]),
    __metadata("design:returntype", Promise)
], MockHcmController.prototype, "getBalances", null);
__decorate([
    (0, common_1.Post)('file-time-off'),
    __param(0, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [file_time_off_dto_1.FileTimeOffDto]),
    __metadata("design:returntype", Promise)
], MockHcmController.prototype, "fileTimeOff", null);
__decorate([
    (0, common_1.Post)('balance-change'),
    __param(0, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [balance_change_dto_1.BalanceChangeDto]),
    __metadata("design:returntype", Promise)
], MockHcmController.prototype, "balanceChange", null);
__decorate([
    (0, common_1.Post)('reset'),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", Promise)
], MockHcmController.prototype, "reset", null);
exports.MockHcmController = MockHcmController = __decorate([
    (0, common_1.Controller)('mock-hcm'),
    __metadata("design:paramtypes", [mock_hcm_service_1.MockHcmService])
], MockHcmController);
