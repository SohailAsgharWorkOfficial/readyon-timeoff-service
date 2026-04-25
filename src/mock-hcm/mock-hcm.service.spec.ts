import { MockHcmService } from './mock-hcm.service';

describe('MockHcmService', () => {
  it('rejects negative balance changes', () => {
    const svc = new MockHcmService();
    svc.reset();
    expect(() =>
      svc.applyBalanceChange({
        employeeId: 'ext-employee-123',
        locationId: 'ext-location-CHI',
        setAvailableDays: -1,
      }),
    ).toThrow();
  });

  it('getEmployee/listLeaveTypes/getBalances basic behavior', async () => {
    const svc = new MockHcmService();
    svc.reset();

    const employee = await svc.getEmployee('ext-employee-123');
    expect(employee?.externalLocationId).toBe('ext-location-CHI');

    const missing = await svc.getEmployee('missing');
    expect(missing).toBeNull();

    const leaveTypes = await svc.listLeaveTypes();
    expect(leaveTypes.length).toBeGreaterThan(0);

    const balances = await svc.getBalances('ext-employee-123');
    expect(balances.length).toBe(1);
    expect(balances[0].availableAmount).toBe(10);

    const noBalances = await svc.getBalances('missing');
    expect(noBalances).toEqual([]);
  });

  it('getMockBalance rejects unknown employee', () => {
    const svc = new MockHcmService();
    svc.reset();
    expect(() => svc.getMockBalance('missing', 'x')).toThrow();
  });

  it('fileTimeOff rejects requestedDays <= 0 and insufficient balance', async () => {
    const svc = new MockHcmService();
    svc.reset();

    await expect(
      svc.fileTimeOff({
        employeeId: 'ext-employee-123',
        locationId: 'ext-location-CHI',
        requestedDays: 0,
      }),
    ).rejects.toBeTruthy();

    await expect(
      svc.fileTimeOff({
        employeeId: 'ext-employee-123',
        locationId: 'ext-location-CHI',
        requestedDays: 100,
      }),
    ).rejects.toBeTruthy();
  });

  it('maybeFail with timeout mode throws HCM_UNAVAILABLE', async () => {
    const svc = new MockHcmService();
    svc.reset();
    svc.setFailureSimulation({ mode: 'timeout', failNext: 1, delayMs: 1 });
    await expect(svc.getEmployee('ext-employee-123')).rejects.toMatchObject({ code: 'HCM_UNAVAILABLE' });
  });

  it('fileTimeOff is idempotent with clientRequestId', async () => {
    const svc = new MockHcmService();
    svc.reset();

    const first = await svc.fileTimeOff({
      employeeId: 'ext-employee-123',
      locationId: 'ext-location-CHI',
      requestedDays: 1,
      clientRequestId: 'cr-1',
    });

    const second = await svc.fileTimeOff({
      employeeId: 'ext-employee-123',
      locationId: 'ext-location-CHI',
      requestedDays: 1,
      clientRequestId: 'cr-1',
    });

    expect(second.hcmReferenceId).toBe(first.hcmReferenceId);

    const bal = svc.getMockBalance('ext-employee-123', 'ext-location-CHI');
    expect(bal.availableDays).toBe(9);
    expect(bal.reservedDays).toBe(1);
  });

  it('rejects clientRequestId reuse with different payload', async () => {
    const svc = new MockHcmService();
    svc.reset();

    await svc.fileTimeOff({
      employeeId: 'ext-employee-123',
      locationId: 'ext-location-CHI',
      requestedDays: 1,
      clientRequestId: 'cr-2',
    });

    await expect(
      svc.fileTimeOff({
        employeeId: 'ext-employee-123',
        locationId: 'ext-location-CHI',
        requestedDays: 2,
        clientRequestId: 'cr-2',
      }),
    ).rejects.toBeTruthy();
  });

  it('validateTimeOffRequest returns INVALID_DIMENSION for mismatched location', async () => {
    const svc = new MockHcmService();
    svc.reset();

    const res = await svc.validateTimeOffRequest({
      externalEmployeeId: 'ext-employee-123',
      externalLocationId: 'ext-location-NYC',
      externalLeaveTypeId: 'ext-leave-type-VAC',
      startDate: '2026-05-01',
      endDate: '2026-05-01',
      amount: 1,
    });

    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.reason).toBe('INVALID_DIMENSION');
  });

  it('maybeFail decrements failNext and throws', async () => {
    const svc = new MockHcmService();
    svc.reset();
    svc.setFailureSimulation({ mode: 'error', failNext: 1, errorStatus: 503, errorCode: 'HCM_UNAVAILABLE' });

    await expect(svc.maybeFail()).rejects.toBeTruthy();
    // next call should not fail because failNext is now 0
    await expect(svc.maybeFail()).resolves.toBeUndefined();
  });
});
