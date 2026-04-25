import { ArgumentsHost, HttpException, HttpStatus } from '@nestjs/common';
import { AppException } from './app-exception';
import { HttpExceptionEnvelopeFilter } from './http-exception.filter';

function createHost() {
  const json = jest.fn();
  const status = jest.fn().mockReturnValue({ json });
  const getResponse = jest.fn().mockReturnValue({ status });
  const getRequest = jest.fn().mockReturnValue({ url: '/v1/x', method: 'GET' });

  const host: Partial<ArgumentsHost> = {
    switchToHttp: () =>
      ({
        getResponse,
        getRequest,
      }) as any,
  };

  return { host: host as ArgumentsHost, status, json };
}

describe('HttpExceptionEnvelopeFilter', () => {
  it('wraps AppException into error envelope', () => {
    const filter = new HttpExceptionEnvelopeFilter();
    const { host, status, json } = createHost();

    filter.catch(
      new AppException({
        status: HttpStatus.BAD_REQUEST,
        code: 'INVALID_INPUT',
        message: 'bad',
        details: { a: 1 },
      }),
      host,
    );

    expect(status).toHaveBeenCalledWith(400);
    expect(json).toHaveBeenCalledWith({
      error: { code: 'INVALID_INPUT', message: 'bad', details: { a: 1 } },
    });
  });

  it('wraps HttpException into envelope', () => {
    const filter = new HttpExceptionEnvelopeFilter();
    const { host, status, json } = createHost();

    filter.catch(new HttpException({ message: ['x', 'y'] }, 400), host);

    expect(status).toHaveBeenCalledWith(400);
    expect(json).toHaveBeenCalled();
    const payload = (json.mock.calls[0] as any)[0];
    expect(payload.error.code).toBe('INVALID_INPUT');
    expect(payload.error.message).toContain('x');
  });

  it('maps common HttpException statuses to stable error codes', () => {
    const filter = new HttpExceptionEnvelopeFilter();

    const cases: Array<{ status: number; expectedCode: string }> = [
      { status: 401, expectedCode: 'UNAUTHORIZED' },
      { status: 403, expectedCode: 'FORBIDDEN' },
      { status: 404, expectedCode: 'NOT_FOUND' },
      { status: 409, expectedCode: 'CONFLICT' },
      { status: 422, expectedCode: 'UNPROCESSABLE_ENTITY' },
      { status: 429, expectedCode: 'RATE_LIMITED' },
      { status: 503, expectedCode: 'SERVICE_UNAVAILABLE' },
    ];

    for (const c of cases) {
      const { host, status, json } = createHost();
      filter.catch(new HttpException('x', c.status), host);

      expect(status).toHaveBeenCalledWith(c.status);
      const payload = (json.mock.calls[0] as any)[0];
      expect(payload.error.code).toBe(c.expectedCode);
    }
  });

  it('uses message precedence for HttpException payloads', () => {
    const filter = new HttpExceptionEnvelopeFilter();

    // payload is a string
    {
      const { host, json } = createHost();
      filter.catch(new HttpException('direct-string', 409), host);
      const payload = (json.mock.calls[0] as any)[0];
      expect(payload.error.message).toBe('direct-string');
    }

    // payload.message is a string
    {
      const { host, json } = createHost();
      filter.catch(new HttpException({ message: 'from-object' }, 409), host);
      const payload = (json.mock.calls[0] as any)[0];
      expect(payload.error.message).toBe('from-object');
    }
  });

  it('wraps unknown exception into INTERNAL envelope', () => {
    const filter = new HttpExceptionEnvelopeFilter();
    const { host, status, json } = createHost();

    filter.catch(new Error('boom'), host);

    expect(status).toHaveBeenCalledWith(500);
    const payload = (json.mock.calls[0] as any)[0];
    expect(payload.error.code).toBe('INTERNAL');
  });
});
