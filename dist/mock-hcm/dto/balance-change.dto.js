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
exports.BalanceChangeDto = exports.FailureSimulationDto = void 0;
const class_validator_1 = require("class-validator");
const class_transformer_1 = require("class-transformer");
const APP_ERROR_CODES = [
    'INVALID_INPUT',
    'NOT_FOUND',
    'CONFLICT',
    'DB_BUSY',
    'INTERNAL',
    'EMPLOYEE_NOT_FOUND',
    'LEAVE_TYPE_NOT_FOUND',
    'OVERLAPPING_REQUEST',
    'IDEMPOTENCY_KEY_REQUIRED',
    'IDEMPOTENCY_KEY_REUSE',
    'IDEMPOTENCY_IN_PROGRESS',
    'INSUFFICIENT_BALANCE',
    'HCM_UNAVAILABLE',
];
class FailureSimulationDto {
    mode;
    delayMs;
    failNext;
    errorStatus;
    errorCode;
}
exports.FailureSimulationDto = FailureSimulationDto;
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], FailureSimulationDto.prototype, "mode", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(0),
    __metadata("design:type", Number)
], FailureSimulationDto.prototype, "delayMs", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(0),
    __metadata("design:type", Number)
], FailureSimulationDto.prototype, "failNext", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(400),
    __metadata("design:type", Number)
], FailureSimulationDto.prototype, "errorStatus", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsIn)(APP_ERROR_CODES),
    __metadata("design:type", String)
], FailureSimulationDto.prototype, "errorCode", void 0);
class BalanceChangeDto {
    employeeId;
    locationId;
    deltaAvailableDays;
    setAvailableDays;
    deltaReservedDays;
    setReservedDays;
    simulate;
}
exports.BalanceChangeDto = BalanceChangeDto;
__decorate([
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], BalanceChangeDto.prototype, "employeeId", void 0);
__decorate([
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], BalanceChangeDto.prototype, "locationId", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsNumber)(),
    __metadata("design:type", Number)
], BalanceChangeDto.prototype, "deltaAvailableDays", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsNumber)(),
    __metadata("design:type", Number)
], BalanceChangeDto.prototype, "setAvailableDays", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsNumber)(),
    __metadata("design:type", Number)
], BalanceChangeDto.prototype, "deltaReservedDays", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsNumber)(),
    __metadata("design:type", Number)
], BalanceChangeDto.prototype, "setReservedDays", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.ValidateNested)(),
    (0, class_transformer_1.Type)(() => FailureSimulationDto),
    __metadata("design:type", FailureSimulationDto)
], BalanceChangeDto.prototype, "simulate", void 0);
