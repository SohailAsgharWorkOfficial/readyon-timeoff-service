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
exports.BatchBalancesController = void 0;
const common_1 = require("@nestjs/common");
const class_transformer_1 = require("class-transformer");
const class_validator_1 = require("class-validator");
const sync_service_1 = require("./sync.service");
class BatchBalanceUpdateDto {
    employeeId;
    locationId;
    availableDays;
    lastSyncedAt;
}
__decorate([
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], BatchBalanceUpdateDto.prototype, "employeeId", void 0);
__decorate([
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], BatchBalanceUpdateDto.prototype, "locationId", void 0);
__decorate([
    (0, class_validator_1.IsNumber)(),
    (0, class_validator_1.Min)(0),
    __metadata("design:type", Number)
], BatchBalanceUpdateDto.prototype, "availableDays", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsISO8601)(),
    __metadata("design:type", String)
], BatchBalanceUpdateDto.prototype, "lastSyncedAt", void 0);
class BatchBalancesDto {
    balances;
}
__decorate([
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ValidateNested)({ each: true }),
    (0, class_transformer_1.Type)(() => BatchBalanceUpdateDto),
    __metadata("design:type", Array)
], BatchBalancesDto.prototype, "balances", void 0);
let BatchBalancesController = class BatchBalancesController {
    syncService;
    constructor(syncService) {
        this.syncService = syncService;
    }
    async batch(body) {
        const result = await this.syncService.applyBatchBalanceUpdates(body.balances);
        return { status: 'accepted', updated: result.updated };
    }
};
exports.BatchBalancesController = BatchBalancesController;
__decorate([
    (0, common_1.Post)('batch-balances'),
    (0, common_1.HttpCode)(common_1.HttpStatus.ACCEPTED),
    __param(0, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [BatchBalancesDto]),
    __metadata("design:returntype", Promise)
], BatchBalancesController.prototype, "batch", null);
exports.BatchBalancesController = BatchBalancesController = __decorate([
    (0, common_1.Controller)('sync/hcm'),
    __metadata("design:paramtypes", [sync_service_1.SyncService])
], BatchBalancesController);
