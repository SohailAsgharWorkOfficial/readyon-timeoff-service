import { FakeHcmClient } from './fake-hcm.client';

describe('FakeHcmClient', () => {
  it('validates request when balance sufficient', async () => {
    const client = new FakeHcmClient();
    const result = await client.validateTimeOffRequest({
      externalEmployeeId: 'ext-employee-123',
      externalLocationId: 'ext-location-CHI',
      externalLeaveTypeId: 'ext-leave-type-VAC',
      startDate: '2026-05-01',
      endDate: '2026-05-03',
      amount: 3,
    });
    expect(result.ok).toBe(true);
  });
});

