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
exports.RequestsController = void 0;
const common_1 = require("@nestjs/common");
const create_pending_request_dto_1 = require("./dto/create-pending-request.dto");
const requests_service_1 = require("./requests.service");
let RequestsController = class RequestsController {
    requestsService;
    constructor(requestsService) {
        this.requestsService = requestsService;
    }
    async createPending(idempotencyKey, body) {
        const created = await this.requestsService.createPending({ idempotencyKey, dto: body });
        return {
            id: created.id,
            employeeId: created.employeeId,
            locationId: created.locationId,
            requestedDays: created.requestedDays,
            status: created.status,
            idempotencyKey: created.idempotencyKey,
            hcmReferenceId: created.hcmReferenceId,
            failureReason: created.failureReason,
            createdAt: created.createdAt.toISOString(),
            updatedAt: created.updatedAt.toISOString(),
        };
    }
    async approve(id) {
        const updated = await this.requestsService.approve(id);
        return updated;
    }
    async reject(id) {
        const updated = await this.requestsService.reject(id);
        return updated;
    }
    async cancel(id) {
        const updated = await this.requestsService.cancel(id);
        return updated;
    }
};
exports.RequestsController = RequestsController;
__decorate([
    (0, common_1.Post)(),
    __param(0, (0, common_1.Headers)('idempotency-key')),
    __param(1, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, create_pending_request_dto_1.CreatePendingTimeOffRequestDto]),
    __metadata("design:returntype", Promise)
], RequestsController.prototype, "createPending", null);
__decorate([
    (0, common_1.Post)(':id/approve'),
    __param(0, (0, common_1.Param)('id')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", Promise)
], RequestsController.prototype, "approve", null);
__decorate([
    (0, common_1.Post)(':id/reject'),
    __param(0, (0, common_1.Param)('id')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", Promise)
], RequestsController.prototype, "reject", null);
__decorate([
    (0, common_1.Post)(':id/cancel'),
    __param(0, (0, common_1.Param)('id')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", Promise)
], RequestsController.prototype, "cancel", null);
exports.RequestsController = RequestsController = __decorate([
    (0, common_1.Controller)('time-off/requests'),
    __metadata("design:paramtypes", [requests_service_1.RequestsService])
], RequestsController);
