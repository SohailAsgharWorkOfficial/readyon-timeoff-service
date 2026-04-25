import { Test } from '@nestjs/testing';
import { RequestsController } from './requests.controller';
import { RequestsService } from './requests.service';

describe('RequestsController', () => {
  it('creates controller', async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [RequestsController],
      providers: [
        {
          provide: RequestsService,
          useValue: {
            createPending: jest.fn(),
            approve: jest.fn(),
            reject: jest.fn(),
            cancel: jest.fn(),
          },
        },
      ],
    }).compile();

    expect(moduleRef.get(RequestsController)).toBeDefined();
    await moduleRef.close();
  });
});
