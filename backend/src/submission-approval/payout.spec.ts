import { computePayout, tier2HoursProblem } from './payout';

describe('computePayout', () => {
  it('caps the reviewer at what Robert verified minus the deflate', () => {
    // Project 1272: reviewer approved 6.2h, Robert credited 6.73h, the fraud
    // reviewer asked for 1.3h off.
    expect(
      computePayout({
        reviewerApprovedHours: 6.2,
        priorPaidHours: 0,
        creditedHours: 6.73,
        deflateHours: 1.3,
      }),
    ).toEqual({
      reviewerApprovedHours: 6.2,
      priorPaidHours: 0,
      creditedHours: 6.73,
      deflateHours: 1.3,
      verifiedThisShip: 5.43,
      capHours: 5.43,
      payableHours: 5.43,
      heldBackHours: 0.77,
      newHoursThisShip: 5.43,
    });
  });

  it("pays the reviewer's figure when it's under the cap", () => {
    const payout = computePayout({
      reviewerApprovedHours: 3.7,
      priorPaidHours: 0,
      creditedHours: 9.63,
      deflateHours: null,
    });
    expect(payout.payableHours).toBe(3.7);
    expect(payout.heldBackHours).toBe(0);
  });

  it('builds a reship cap on what was paid before', () => {
    // Paid 10h last ship; reviewer now approves 18h in total; Robert credited
    // 6h for the new window. Cap is 16h, so 2h waits for a later ship.
    const payout = computePayout({
      reviewerApprovedHours: 18,
      priorPaidHours: 10,
      creditedHours: 6,
      deflateHours: 0,
    });
    expect(payout.capHours).toBe(16);
    expect(payout.payableHours).toBe(16);
    expect(payout.heldBackHours).toBe(2);
    expect(payout.newHoursThisShip).toBe(6);
  });

  it('carries held-back hours to the next ship', () => {
    // Ship 1: reviewer 10h, Robert verified 8h → paid 8h (2h held back).
    const first = computePayout({
      reviewerApprovedHours: 10,
      priorPaidHours: 0,
      creditedHours: 8,
      deflateHours: null,
    });
    expect(first.payableHours).toBe(8);
    // Ship 2: reviewer 15h in total, Robert verifies 7h more → all 15h paid,
    // including the 2h held back on ship 1.
    const second = computePayout({
      reviewerApprovedHours: 15,
      priorPaidHours: first.payableHours,
      creditedHours: 7,
      deflateHours: null,
    });
    expect(second.payableHours).toBe(15);
    expect(second.heldBackHours).toBe(0);
    expect(second.newHoursThisShip).toBe(7);
  });

  it('never verifies negative time when the deflate is larger than the credit', () => {
    const payout = computePayout({
      reviewerApprovedHours: 12,
      priorPaidHours: 10,
      creditedHours: 1,
      deflateHours: 3,
    });
    expect(payout.verifiedThisShip).toBe(0);
    expect(payout.payableHours).toBe(10);
    expect(payout.newHoursThisShip).toBe(0);
  });

  it("doesn't cap when Robert's hours are unknown", () => {
    const payout = computePayout({
      reviewerApprovedHours: 15.9,
      priorPaidHours: 0,
      creditedHours: null,
      deflateHours: 2,
    });
    expect(payout.verifiedThisShip).toBeNull();
    expect(payout.capHours).toBeNull();
    expect(payout.payableHours).toBe(15.9);
  });

  it('pays the reviewer figure even below what was already paid', () => {
    const payout = computePayout({
      reviewerApprovedHours: 8,
      priorPaidHours: 10,
      creditedHours: 5,
      deflateHours: null,
    });
    expect(payout.payableHours).toBe(8);
    expect(payout.newHoursThisShip).toBe(0);
  });
});

describe('tier2HoursProblem', () => {
  const capped = computePayout({
    reviewerApprovedHours: 6.2,
    priorPaidHours: 0,
    creditedHours: 6.73,
    deflateHours: 1.3,
  });
  const uncapped = computePayout({
    reviewerApprovedHours: 6.2,
    priorPaidHours: 0,
    creditedHours: 20,
    deflateHours: null,
  });

  it('allows the payable figure or anything lower', () => {
    expect(tier2HoursProblem(5.43, capped, { isSuperadmin: false })).toBeNull();
    expect(tier2HoursProblem(4, capped, { isSuperadmin: false })).toBeNull();
    expect(tier2HoursProblem(0, capped, { isSuperadmin: false })).toBeNull();
  });

  it('refuses negative or non-numeric hours', () => {
    expect(tier2HoursProblem(-1, capped, { isSuperadmin: true })).toMatch(
      /zero or more/,
    );
    expect(tier2HoursProblem(NaN, capped, { isSuperadmin: true })).toMatch(
      /zero or more/,
    );
  });

  it('keeps non-superadmins at or under the payable figure', () => {
    expect(tier2HoursProblem(6, capped, { isSuperadmin: false })).toMatch(
      /Robert verified/,
    );
    expect(tier2HoursProblem(7, uncapped, { isSuperadmin: false })).toMatch(
      /reviewer approved/,
    );
  });

  it('lets a superadmin go higher only with a note', () => {
    expect(
      tier2HoursProblem(6.2, capped, { isSuperadmin: true, note: ' ' }),
    ).toMatch(/note/);
    expect(
      tier2HoursProblem(6.2, capped, {
        isSuperadmin: true,
        note: 'Robert missed a second machine',
      }),
    ).toBeNull();
  });
});
