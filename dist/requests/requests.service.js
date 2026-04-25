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
exports.RequestsService = void 0;
const common_1 = require("@nestjs/common");
const typeorm_1 = require("@nestjs/typeorm");
const typeorm_2 = require("typeorm");
const app_exception_1 = require("../common/app-exception");
const balance_entity_1 = require("../balances/entities/balance.entity");
const mock_hcm_service_1 = require("../mock-hcm/mock-hcm.service");
const time_off_request_entity_1 = require("./entities/time-off-request.entity");
const crypto_1 = require("crypto");
const write_lock_service_1 = require("../common/write-lock.service");
function ensureNonNegativeEffective(balance) {
    if (balance.availableDays - balance.reservedDays < 0) {
        throw new app_exception_1.AppException({
            status: common_1.HttpStatus.INTERNAL_SERVER_ERROR,
            code: 'INTERNAL',
            message: 'Balance invariant violated: availableDays - reservedDays < 0',
            details: { availableDays: balance.availableDays, reservedDays: balance.reservedDays },
        });
    }
}
function reserve(balance, days) {
    ensureNonNegativeEffective(balance);
    if (balance.availableDays - balance.reservedDays < days) {
        throw new app_exception_1.AppException({
            status: common_1.HttpStatus.UNPROCESSABLE_ENTITY,
            code: 'INSUFFICIENT_BALANCE',
            message: 'Insufficient balance (local)',
            details: { availableDays: balance.availableDays, reservedDays: balance.reservedDays, requestedDays: days },
        });
    }
    balance.reservedDays += days;
    ensureNonNegativeEffective(balance);
}
function releaseReservation(balance, days) {
    if (days <= 0)
        return;
    ensureNonNegativeEffective(balance);
    if (balance.reservedDays < days) {
        throw new app_exception_1.AppException({
            status: common_1.HttpStatus.INTERNAL_SERVER_ERROR,
            code: 'INTERNAL',
            message: 'Balance invariant violated: reservedDays < release amount',
            details: { reservedDays: balance.reservedDays, releaseDays: days },
        });
    }
    balance.reservedDays -= days;
    ensureNonNegativeEffective(balance);
}
function deductAvailableAndRelease(balance, days) {
    if (days <= 0)
        return;
    ensureNonNegativeEffective(balance);
    if (balance.reservedDays < days) {
        throw new app_exception_1.AppException({
            status: common_1.HttpStatus.INTERNAL_SERVER_ERROR,
            code: 'INTERNAL',
            message: 'Balance invariant violated: reservedDays < requestedDays',
            details: { reservedDays: balance.reservedDays, requestedDays: days },
        });
    }
    if (balance.availableDays < days) {
        throw new app_exception_1.AppException({
            status: common_1.HttpStatus.INTERNAL_SERVER_ERROR,
            code: 'INTERNAL',
            message: 'Balance invariant violated: availableDays < requestedDays at approval time',
            details: { availableDays: balance.availableDays, requestedDays: days },
        });
    }
    balance.reservedDays -= days;
    balance.availableDays -= days;
    ensureNonNegativeEffective(balance);
}
function isSqliteBusyError(err) {
    const message = err?.message;
    if (typeof message !== 'string')
        return false;
    return message.includes('SQLITE_BUSY') || message.toLowerCase().includes('database is locked');
}
function sleep(ms) {
    return new Promise((resolve) => {
        const handle = setTimeout(resolve, ms);
        handle.unref?.();
    });
}
let RequestsService = class RequestsService {
    dataSource;
    requestsRepository;
    balancesRepository;
    mockHcmService;
    writeLock;
    constructor(dataSource, requestsRepository, balancesRepository, mockHcmService, writeLock) {
        this.dataSource = dataSource;
        this.requestsRepository = requestsRepository;
        this.balancesRepository = balancesRepository;
        this.mockHcmService = mockHcmService;
        this.writeLock = writeLock;
    }
    async getById(id) {
        return this.requestsRepository.findOne({ where: { id } });
    }
    async createPending(params) {
        return this.writeLock.runExclusive(async () => this.createPendingUnsafe(params));
    }
    async createPendingUnsafe(params) {
        const idempotencyKey = params.idempotencyKey?.trim();
        if (!idempotencyKey) {
            throw new app_exception_1.AppException({
                status: common_1.HttpStatus.BAD_REQUEST,
                code: 'IDEMPOTENCY_KEY_REQUIRED',
                message: 'Idempotency-Key header is required',
            });
        }
        if (idempotencyKey.length > 128) {
            throw new app_exception_1.AppException({ status: common_1.HttpStatus.BAD_REQUEST, code: 'INVALID_INPUT', message: 'Idempotency-Key is too long' });
        }
        const { employeeId, locationId, requestedDays } = params.dto;
        if (requestedDays <= 0) {
            throw new app_exception_1.AppException({ status: common_1.HttpStatus.BAD_REQUEST, code: 'INVALID_INPUT', message: 'requestedDays must be > 0' });
        }
        // Idempotency replay (employeeId + idempotencyKey).
        const existing = await this.requestsRepository.findOne({ where: { employeeId, idempotencyKey } });
        if (existing) {
            if (existing.locationId !== locationId || existing.requestedDays !== requestedDays) {
                throw new app_exception_1.AppException({
                    status: common_1.HttpStatus.CONFLICT,
                    code: 'IDEMPOTENCY_KEY_REUSE',
                    message: 'Idempotency key reused with a different request payload',
                });
            }
            return existing;
        }
        // Validate dimensions + check realtime balance in HCM.
        let hcmBalance;
        try {
            await this.mockHcmService.maybeFail();
            const b = this.mockHcmService.getMockBalance(employeeId, locationId);
            hcmBalance = { availableDays: b.availableDays, reservedDays: b.reservedDays };
        }
        catch (e) {
            if (e instanceof app_exception_1.AppException) {
                // Preserve clear error responses for invalid dimensions / not found.
                throw e;
            }
            // Keep the behavior explicit: if HCM is unavailable, fail closed.
            throw new app_exception_1.AppException({
                status: common_1.HttpStatus.SERVICE_UNAVAILABLE,
                code: 'HCM_UNAVAILABLE',
                message: 'HCM unavailable',
            });
        }
        if (hcmBalance.availableDays < requestedDays) {
            throw new app_exception_1.AppException({
                status: common_1.HttpStatus.UNPROCESSABLE_ENTITY,
                code: 'INSUFFICIENT_BALANCE',
                message: 'Insufficient balance (HCM realtime)',
                details: { hcmAvailableDays: hcmBalance.availableDays, requestedDays },
            });
        }
        // Transaction: ensure local balance exists, then reserve and create request.
        // SQLite can throw SQLITE_BUSY under concurrent writers; retry a few times for deterministic behavior.
        const maxAttempts = 3;
        for (let attempt = 1; attempt <= maxAttempts; attempt++) {
            const queryRunner = this.dataSource.createQueryRunner();
            await queryRunner.connect();
            await queryRunner.startTransaction();
            try {
                let localBalance = await queryRunner.manager.findOne(balance_entity_1.BalanceEntity, { where: { employeeId, locationId } });
                if (!localBalance) {
                    try {
                        localBalance = queryRunner.manager.create(balance_entity_1.BalanceEntity, {
                            employeeId,
                            locationId,
                            availableDays: hcmBalance.availableDays,
                            reservedDays: 0,
                            lastSyncedAt: new Date(),
                        });
                        localBalance = await queryRunner.manager.save(localBalance);
                    }
                    catch (err) {
                        // Concurrent creators can collide on the unique (employeeId, locationId) constraint.
                        if (typeof err?.message === 'string' && err.message.includes('UNIQUE')) {
                            localBalance = await queryRunner.manager.findOne(balance_entity_1.BalanceEntity, { where: { employeeId, locationId } });
                            if (!localBalance)
                                throw err;
                        }
                        else {
                            throw err;
                        }
                    }
                }
                reserve(localBalance, requestedDays);
                await queryRunner.manager.save(localBalance);
                const request = queryRunner.manager.create(time_off_request_entity_1.TimeOffRequestEntity, {
                    employeeId,
                    locationId,
                    requestedDays,
                    status: 'PENDING',
                    idempotencyKey,
                    hcmReferenceId: null,
                    failureReason: null,
                });
                const saved = await queryRunner.manager.save(request);
                await queryRunner.commitTransaction();
                return saved;
            }
            catch (err) {
                await queryRunner.rollbackTransaction();
                // If a concurrent request won the unique constraint, return it as idempotent replay.
                if (typeof err?.message === 'string' && err.message.includes('UNIQUE')) {
                    const replay = await this.requestsRepository.findOne({ where: { employeeId, idempotencyKey } });
                    if (replay)
                        return replay;
                }
                if (isSqliteBusyError(err) && attempt < maxAttempts) {
                    await queryRunner.release();
                    await sleep(25 * attempt);
                    continue;
                }
                if (isSqliteBusyError(err)) {
                    throw new app_exception_1.AppException({
                        status: common_1.HttpStatus.SERVICE_UNAVAILABLE,
                        code: 'DB_BUSY',
                        message: 'Database busy; retry',
                    });
                }
                throw err;
            }
            finally {
                // If commit succeeded we already returned; otherwise ensure release happens.
                try {
                    await queryRunner.release();
                }
                catch {
                    // ignore
                }
            }
        }
        throw new app_exception_1.AppException({ status: common_1.HttpStatus.SERVICE_UNAVAILABLE, code: 'DB_BUSY', message: 'Database busy; retry' });
    }
    async approve(id) {
        return this.writeLock.runExclusive(async () => this.approveUnsafe(id));
    }
    async approveUnsafe(id) {
        // Phase 1: mark intent (generate stable HCM client request id) under a transaction.
        const pre = this.dataSource.createQueryRunner();
        await pre.connect();
        await pre.startTransaction();
        let employeeId;
        let locationId;
        let requestedDays;
        let clientRequestId;
        try {
            const req = await pre.manager.findOne(time_off_request_entity_1.TimeOffRequestEntity, { where: { id } });
            if (!req)
                throw new app_exception_1.AppException({ status: common_1.HttpStatus.NOT_FOUND, code: 'NOT_FOUND', message: 'Not found' });
            if (req.status === 'APPROVED') {
                await pre.commitTransaction();
                return req;
            }
            if (req.status !== 'PENDING') {
                throw new app_exception_1.AppException({ status: common_1.HttpStatus.CONFLICT, code: 'CONFLICT', message: 'Only PENDING can be approved' });
            }
            const bal = await pre.manager.findOne(balance_entity_1.BalanceEntity, { where: { employeeId: req.employeeId, locationId: req.locationId } });
            if (!bal)
                throw new app_exception_1.AppException({ status: common_1.HttpStatus.NOT_FOUND, code: 'NOT_FOUND', message: 'Balance not found' });
            ensureNonNegativeEffective(bal);
            if (bal.reservedDays < req.requestedDays) {
                throw new app_exception_1.AppException({
                    status: common_1.HttpStatus.INTERNAL_SERVER_ERROR,
                    code: 'INTERNAL',
                    message: 'Balance invariant violated: reservedDays < requestedDays for pending request',
                });
            }
            if (!req.hcmReferenceId) {
                req.hcmReferenceId = (0, crypto_1.randomUUID)();
                await pre.manager.save(req);
            }
            employeeId = req.employeeId;
            locationId = req.locationId;
            requestedDays = req.requestedDays;
            clientRequestId = req.hcmReferenceId;
            await pre.commitTransaction();
        }
        catch (err) {
            await pre.rollbackTransaction();
            throw err;
        }
        finally {
            await pre.release();
        }
        // Phase 2: call HCM (idempotent via clientRequestId).
        let filed;
        try {
            filed = await this.mockHcmService.fileTimeOff({
                employeeId,
                locationId,
                requestedDays,
                clientRequestId,
            });
        }
        catch (e) {
            // If HCM is unavailable/timeout, do NOT mutate local state; keep reservation and allow retry.
            if (e instanceof app_exception_1.AppException && (e.code === 'HCM_UNAVAILABLE' || e.getStatus?.() === common_1.HttpStatus.SERVICE_UNAVAILABLE)) {
                throw e;
            }
            // For deterministic HCM failures, mark FAILED and release reservation.
            const post = this.dataSource.createQueryRunner();
            await post.connect();
            await post.startTransaction();
            try {
                const req = await post.manager.findOne(time_off_request_entity_1.TimeOffRequestEntity, { where: { id } });
                if (!req)
                    throw new app_exception_1.AppException({ status: common_1.HttpStatus.NOT_FOUND, code: 'NOT_FOUND', message: 'Not found' });
                if (req.status !== 'PENDING') {
                    await post.commitTransaction();
                    return req;
                }
                const bal = await post.manager.findOne(balance_entity_1.BalanceEntity, { where: { employeeId: req.employeeId, locationId: req.locationId } });
                if (!bal)
                    throw new app_exception_1.AppException({ status: common_1.HttpStatus.NOT_FOUND, code: 'NOT_FOUND', message: 'Balance not found' });
                releaseReservation(bal, req.requestedDays);
                req.status = 'FAILED';
                req.failureReason = e?.message ?? 'HCM failure';
                await post.manager.save(bal);
                await post.manager.save(req);
                await post.commitTransaction();
                return req;
            }
            catch (err) {
                await post.rollbackTransaction();
                throw err;
            }
            finally {
                await post.release();
            }
        }
        // Phase 3: finalize locally under a transaction (deduct + approve).
        const finalize = this.dataSource.createQueryRunner();
        await finalize.connect();
        await finalize.startTransaction();
        try {
            const req = await finalize.manager.findOne(time_off_request_entity_1.TimeOffRequestEntity, { where: { id } });
            if (!req)
                throw new app_exception_1.AppException({ status: common_1.HttpStatus.NOT_FOUND, code: 'NOT_FOUND', message: 'Not found' });
            if (req.status === 'APPROVED') {
                await finalize.commitTransaction();
                return req;
            }
            if (req.status !== 'PENDING') {
                throw new app_exception_1.AppException({ status: common_1.HttpStatus.CONFLICT, code: 'CONFLICT', message: 'Request is not pending' });
            }
            if (req.hcmReferenceId !== clientRequestId) {
                throw new app_exception_1.AppException({ status: common_1.HttpStatus.CONFLICT, code: 'CONFLICT', message: 'Approval in progress with a different HCM reference' });
            }
            const bal = await finalize.manager.findOne(balance_entity_1.BalanceEntity, { where: { employeeId: req.employeeId, locationId: req.locationId } });
            if (!bal)
                throw new app_exception_1.AppException({ status: common_1.HttpStatus.NOT_FOUND, code: 'NOT_FOUND', message: 'Balance not found' });
            deductAvailableAndRelease(bal, req.requestedDays);
            req.status = 'APPROVED';
            req.failureReason = null;
            req.hcmReferenceId = filed.hcmReferenceId; // stable, derived from clientRequestId
            await finalize.manager.save(bal);
            await finalize.manager.save(req);
            await finalize.commitTransaction();
            return req;
        }
        catch (err) {
            await finalize.rollbackTransaction();
            throw err;
        }
        finally {
            await finalize.release();
        }
    }
    async reject(id) {
        return this.finalizeWithoutHcm(id, 'REJECTED');
    }
    async cancel(id) {
        return this.finalizeWithoutHcm(id, 'CANCELLED');
    }
    async finalizeWithoutHcm(id, nextStatus) {
        // These are write operations; serialize via lock for SQLite safety.
        return this.writeLock.runExclusive(async () => this.finalizeWithoutHcmUnsafe(id, nextStatus));
    }
    async finalizeWithoutHcmUnsafe(id, nextStatus) {
        const queryRunner = this.dataSource.createQueryRunner();
        await queryRunner.connect();
        await queryRunner.startTransaction();
        try {
            const request = await queryRunner.manager.findOne(time_off_request_entity_1.TimeOffRequestEntity, { where: { id } });
            if (!request)
                throw new app_exception_1.AppException({ status: common_1.HttpStatus.NOT_FOUND, code: 'NOT_FOUND', message: 'Not found' });
            if (request.status !== 'PENDING') {
                throw new app_exception_1.AppException({ status: common_1.HttpStatus.CONFLICT, code: 'CONFLICT', message: 'Only PENDING can be updated' });
            }
            const balance = await queryRunner.manager.findOne(balance_entity_1.BalanceEntity, {
                where: { employeeId: request.employeeId, locationId: request.locationId },
            });
            if (!balance)
                throw new app_exception_1.AppException({ status: common_1.HttpStatus.NOT_FOUND, code: 'NOT_FOUND', message: 'Balance not found' });
            request.status = nextStatus;
            request.failureReason = null;
            request.hcmReferenceId = request.hcmReferenceId ?? null;
            releaseReservation(balance, request.requestedDays);
            await queryRunner.manager.save(balance);
            await queryRunner.manager.save(request);
            await queryRunner.commitTransaction();
            return request;
        }
        catch (err) {
            await queryRunner.rollbackTransaction();
            throw err;
        }
        finally {
            await queryRunner.release();
        }
    }
};
exports.RequestsService = RequestsService;
exports.RequestsService = RequestsService = __decorate([
    (0, common_1.Injectable)(),
    __param(1, (0, typeorm_1.InjectRepository)(time_off_request_entity_1.TimeOffRequestEntity)),
    __param(2, (0, typeorm_1.InjectRepository)(balance_entity_1.BalanceEntity)),
    __metadata("design:paramtypes", [typeorm_2.DataSource,
        typeorm_2.Repository,
        typeorm_2.Repository,
        mock_hcm_service_1.MockHcmService,
        write_lock_service_1.WriteLockService])
], RequestsService);
