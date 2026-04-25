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
var SyncService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.SyncService = void 0;
const common_1 = require("@nestjs/common");
const typeorm_1 = require("@nestjs/typeorm");
const typeorm_2 = require("typeorm");
const hcm_constants_1 = require("../hcm/hcm.constants");
const balance_entity_1 = require("../balances/entities/balance.entity");
const app_exception_1 = require("../common/app-exception");
const write_lock_service_1 = require("../common/write-lock.service");
let SyncService = SyncService_1 = class SyncService {
    hcmClient;
    balancesRepository;
    writeLock;
    logger = new common_1.Logger(SyncService_1.name);
    constructor(hcmClient, balancesRepository, writeLock) {
        this.hcmClient = hcmClient;
        this.balancesRepository = balancesRepository;
        this.writeLock = writeLock;
    }
    async syncEmployeeBalances(externalEmployeeId) {
        const balances = await this.hcmClient.getBalances(externalEmployeeId);
        for (const b of balances) {
            const existing = await this.balancesRepository.findOne({
                where: { employeeId: b.externalEmployeeId, locationId: b.externalLocationId },
            });
            const reservedDays = existing?.reservedDays ?? 0;
            await this.balancesRepository.upsert({
                employeeId: b.externalEmployeeId,
                locationId: b.externalLocationId,
                availableDays: b.availableAmount,
                reservedDays,
                lastSyncedAt: new Date(b.asOf),
            }, ['employeeId', 'locationId']);
        }
        this.logger.log(`Synced balances for ${externalEmployeeId} (${balances.length})`);
        return { updated: balances.length };
    }
    async applyBatchBalanceUpdates(updates) {
        return this.writeLock.runExclusive(async () => {
            for (const u of updates) {
                const existing = await this.balancesRepository.findOne({
                    where: { employeeId: u.employeeId, locationId: u.locationId },
                });
                const reservedDays = existing?.reservedDays ?? 0;
                if (u.availableDays < reservedDays) {
                    throw new app_exception_1.AppException({
                        status: 409,
                        code: 'CONFLICT',
                        message: 'Batch update would violate invariant: availableDays < reservedDays',
                        details: { employeeId: u.employeeId, locationId: u.locationId, availableDays: u.availableDays, reservedDays },
                    });
                }
                await this.balancesRepository.upsert({
                    employeeId: u.employeeId,
                    locationId: u.locationId,
                    availableDays: u.availableDays,
                    reservedDays,
                    lastSyncedAt: u.lastSyncedAt ? new Date(u.lastSyncedAt) : new Date(),
                }, ['employeeId', 'locationId']);
            }
            return { updated: updates.length };
        });
    }
};
exports.SyncService = SyncService;
exports.SyncService = SyncService = SyncService_1 = __decorate([
    (0, common_1.Injectable)(),
    __param(0, (0, common_1.Inject)(hcm_constants_1.HCM_CLIENT)),
    __param(1, (0, typeorm_1.InjectRepository)(balance_entity_1.BalanceEntity)),
    __metadata("design:paramtypes", [Object, typeorm_2.Repository,
        write_lock_service_1.WriteLockService])
], SyncService);
