import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus } from '@nestjs/common';
import { Request, Response } from 'express';
import { AppException } from './app-exception';

function codeFromStatus(status: number): string {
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

@Catch()
export class HttpExceptionEnvelopeFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    const fallbackStatus = HttpStatus.INTERNAL_SERVER_ERROR;
    const fallbackMessage = 'Internal server error';

    if (exception instanceof AppException) {
      response.status(exception.getStatus()).json({
        error: {
          code: exception.code,
          message: exception.message,
          details: exception.details ?? {},
        },
      });
      return;
    }

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const payload = exception.getResponse();

      // ValidationPipe typically returns { message: string[], error: string, statusCode: number }
      const message =
        typeof payload === 'string'
          ? payload
          : typeof (payload as any)?.message === 'string'
            ? (payload as any).message
            : Array.isArray((payload as any)?.message)
              ? (payload as any).message.join('; ')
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
}
