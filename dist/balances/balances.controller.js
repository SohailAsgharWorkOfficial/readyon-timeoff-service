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
exports.BalancesController = void 0;
const common_1 = require("@nestjs/common");
const balances_service_1 = require("./balances.service");
const mock_hcm_service_1 = require("../mock-hcm/mock-hcm.service");
const app_exception_1 = require("../common/app-exception");
let BalancesController = class BalancesController {
    balancesService;
    mockHcmService;
    constructor(balancesService, mockHcmService) {
        this.balancesService = balancesService;
        this.mockHcmService = mockHcmService;
    }
    async get(employeeId, locationId) {
        const local = await this.balancesService.getBalance(employeeId, locationId);
        let hcmVerified = null;
        let hcmError = null;
        try {
            await this.mockHcmService.maybeFail();
            const bal = this.mockHcmService.getMockBalance(employeeId, locationId);
            hcmVerified = {
                availableDays: bal.availableDays,
                reservedDays: bal.reservedDays,
                verifiedAt: new Date().toISOString(),
            };
        }
        catch (e) {
            // If mock HCM fails/unavailable, return local-only view with an error note.
            hcmError = { code: e?.code ?? 'HCM_UNAVAILABLE', message: e?.message ?? 'HCM unavailable' };
        }
        if (!local && !hcmVerified) {
            throw new app_exception_1.AppException({ status: common_1.HttpStatus.NOT_FOUND, code: 'NOT_FOUND', message: 'Balance not found' });
        }
        return {
            employeeId,
            locationId,
            local: local
                ? {
                    availableDays: local.availableDays,
                    reservedDays: local.reservedDays,
                    version: local.version,
                    lastSyncedAt: local.lastSyncedAt ? local.lastSyncedAt.toISOString() : null,
                }
                : null,
            hcmVerified,
            hcmError,
        };
    }
};
exports.BalancesController = BalancesController;
__decorate([
    (0, common_1.Get)(':employeeId/:locationId'),
    __param(0, (0, common_1.Param)('employeeId')),
    __param(1, (0, common_1.Param)('locationId')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, String]),
    __metadata("design:returntype", Promise)
], BalancesController.prototype, "get", null);
exports.BalancesController = BalancesController = __decorate([
    (0, common_1.Controller)('balances'),
    __metadata("design:paramtypes", [balances_service_1.BalancesService,
        mock_hcm_service_1.MockHcmService])
], BalancesController);
