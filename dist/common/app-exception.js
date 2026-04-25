"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.AppException = void 0;
const common_1 = require("@nestjs/common");
class AppException extends common_1.HttpException {
    code;
    details;
    constructor(params) {
        super(params.message, params.status);
        this.code = params.code;
        this.details = params.details;
    }
}
exports.AppException = AppException;
