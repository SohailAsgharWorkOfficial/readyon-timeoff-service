"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.HttpExceptionEnvelopeFilter = void 0;
const common_1 = require("@nestjs/common");
const app_exception_1 = require("./app-exception");
function codeFromStatus(status) {
    switch (status) {
        case 400:
            return 'INVALID_INPUT';
        case 401:
            return 'UNAUTHORIZED';
        case 403:
            return 'FORBIDDEN';
        case 404:
            return 'NOT_FOUND';
        case 409:
            return 'CONFLICT';
        case 422:
            return 'UNPROCESSABLE_ENTITY';
        case 429:
            return 'RATE_LIMITED';
        case 503:
            return 'SERVICE_UNAVAILABLE';
        default:
            return status >= 500 ? 'INTERNAL' : 'CONFLICT';
    }
}
let HttpExceptionEnvelopeFilter = class HttpExceptionEnvelopeFilter {
    catch(exception, host) {
        const ctx = host.switchToHttp();
        const response = ctx.getResponse();
        const request = ctx.getRequest();
        const fallbackStatus = common_1.HttpStatus.INTERNAL_SERVER_ERROR;
        const fallbackMessage = 'Internal server error';
        if (exception instanceof app_exception_1.AppException) {
            response.status(exception.getStatus()).json({
                error: {
                    code: exception.code,
                    message: exception.message,
                    details: exception.details ?? {},
                },
            });
            return;
        }
        if (exception instanceof common_1.HttpException) {
            const status = exception.getStatus();
            const payload = exception.getResponse();
            // ValidationPipe typically returns { message: string[], error: string, statusCode: number }
            const message = typeof payload === 'string'
                ? payload
                : typeof payload?.message === 'string'
                    ? payload.message
                    : Array.isArray(payload?.message)
                        ? payload.message.join('; ')
                        : exception.message;
            response.status(status).json({
                error: {
                    code: codeFromStatus(status),
                    message,
                    details: {
                        path: request.url,
                        method: request.method,
                    },
                },
            });
            return;
        }
        response.status(fallbackStatus).json({
            error: {
                code: 'INTERNAL',
                message: fallbackMessage,
                details: {
                    path: request.url,
                    method: request.method,
                },
            },
        });
    }
};
exports.HttpExceptionEnvelopeFilter = HttpExceptionEnvelopeFilter;
exports.HttpExceptionEnvelopeFilter = HttpExceptionEnvelopeFilter = __decorate([
    (0, common_1.Catch)()
], HttpExceptionEnvelopeFilter);
