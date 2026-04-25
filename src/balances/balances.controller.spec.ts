import { Test } from '@nestjs/testing';
import { BalancesController } from './balances.controller';
import { BalancesService } from './balances.service';
import { MockHcmService } from '../mock-hcm/mock-hcm.service';

describe('BalancesController', () => {
  it('creates controller', async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [BalancesController],
      providers: [
        {
          provide: BalancesService,
          useValue: {
            getBalance: jest.fn().mockResolvedValue(null),
          },
        },
        {
          provide: MockHcmService,
          useValue: {
            getMockBalance: jest.fn(),
          },
        },
      ],
    }).compile();

    expect(moduleRef.get(BalancesController)).toBeDefined();
    await moduleRef.close();
  });
});
