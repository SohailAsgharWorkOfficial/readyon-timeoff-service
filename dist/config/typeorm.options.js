"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.buildTypeOrmOptions = buildTypeOrmOptions;
const fs_1 = require("fs");
const path_1 = require("path");
const balance_entity_1 = require("../balances/entities/balance.entity");
const time_off_request_entity_1 = require("../requests/entities/time-off-request.entity");
function booleanFromEnv(value, defaultValue) {
    if (value === undefined)
        return defaultValue;
    return value.toLowerCase() === 'true' || value === '1';
}
function buildTypeOrmOptions() {
    const dbPath = process.env.DB_PATH ?? 'data/readyon.sqlite';
    const synchronize = booleanFromEnv(process.env.TYPEORM_SYNCHRONIZE, false);
    const logging = booleanFromEnv(process.env.TYPEORM_LOGGING, false);
    if (dbPath !== ':memory:') {
        const dir = (0, path_1.dirname)(dbPath);
        if (dir && dir !== '.' && !(0, fs_1.existsSync)(dir)) {
            (0, fs_1.mkdirSync)(dir, { recursive: true });
        }
    }
    return {
        type: 'sqlite',
        database: dbPath,
        autoLoadEntities: true,
        entities: [balance_entity_1.BalanceEntity, time_off_request_entity_1.TimeOffRequestEntity],
        synchronize,
        logging,
    };
}
