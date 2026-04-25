import { Test } from '@nestjs/testing';
import { SyncController } from './sync.controller';
import { SyncService } from './sync.service';

describe('SyncController', () => {
  it('creates controller', async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [SyncController],
      providers: [
        {
          provide: SyncService,
          useValue: {
            syncEmployeeBalances: jest.fn(),
          },
        },
      ],
    }).compile();

    expect(moduleRef.get(SyncController)).toBeDefined();
    await moduleRef.close();
  });
});
