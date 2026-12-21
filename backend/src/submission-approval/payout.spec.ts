import {
  computePayout,
  hasLargeCountGap,
  newTrackedHours,
  tier2HoursProblem,
} from './payout';
import { buildPayoutLines } from './submission-approval.service';

describe('computePayout', () => {
  it("pays Hackatime's hours, not Robert's lower count", () => {
    // Henry Stickmin: Hackatime tracked 6.4h and Robert counted 5.27h.
    expect(
      computePayout({
        reviewerApprovedHours: 6.4,
        priorPaidHours: 0,
        trackedHours: 6.4,
        creditedHours: 5.27,
        deflateHours: null,
      }),
    ).toEqual({
      reviewerApprovedHours: 6.4,
      priorPaidHours: 0,
      trackedHours: 6.4,
      creditedHours: 5.27,
      deflateHours: null,
      verifiedThisShip: 6.4,
      capHours: 6.4,
      payableHours: 6.4,
      heldBackHours: 0,
      newHoursThisShip: 6.4,
    });
  });

  it('still takes off what the fraud reviewer deducted', () => {
    // ArcherPro: 36h tracked, 2h deducted for AI typing.
    const payout = computePayout({
      reviewerApprovedHours: 36,
      priorPaidHours: 0,
      trackedHours: 36,
      creditedHours: 34.75,
      deflateHours: 2,
    });
    expect(payout.capHours).toBe(34);
    expect(payout.payableHours).toBe(34);
    expect(payout.heldBackHours).toBe(2);
  });

  it("pays the reviewer's figure when it's under the cap", () => {
    const payout = computePayout({
      reviewerApprovedHours: 3.7,
      priorPaidHours: 0,
      trackedHours: 9.7,
      creditedHours: 9.63,
      deflateHours: null,
    });
    expect(payout.payableHours).toBe(3.7);
    expect(payout.heldBackHours).toBe(0);
  });

  it('caps a reship at what was paid before plus its new tracked hours', () => {
    // My First Game: 3.7h paid, 4.3h tracked since, reviewer approved 10h.
    const payout = computePayout({
      reviewerApprovedHours: 10,
      priorPaidHours: 3.7,
      trackedHours: 4.3,
      creditedHours: 4.01,
      deflateHours: 0,
    });
    expect(payout.capHours).toBe(8);
    expect(payout.payableHours).toBe(8);
    expect(payout.heldBackHours).toBe(2);
    expect(payout.newHoursThisShip).toBe(4.3);
  });

  it("doesn't pay more when Robert counts higher than Hackatime", () => {
    const payout = computePayout({
      reviewerApprovedHours: 14.5,
      priorPaidHours: 0,
      trackedHours: 13.7,
      creditedHours: 14.45,
      deflateHours: null,
    });
    expect(payout.payableHours).toBe(13.7);
  });

  it('never counts negative time when the deduction is larger than the ship', () => {
    const payout = computePayout({
      reviewerApprovedHours: 12,
      priorPaidHours: 10,
      trackedHours: 1,
      creditedHours: 1,
      deflateHours: 3,
    });
    expect(payout.verifiedThisShip).toBe(0);
    expect(payout.payableHours).toBe(10);
    expect(payout.newHoursThisShip).toBe(0);
  });

  it("caps the same way when Robert didn't report its count", () => {
    const payout = computePayout({
      reviewerApprovedHours: 15.9,
      priorPaidHours: 0,
      trackedHours: 12,
      creditedHours: null,
      deflateHours: 2,
    });
    expect(payout.payableHours).toBe(10);
  });

  it("doesn't cap when the Hackatime hours are unknown", () => {
    const payout = computePayout({
      reviewerApprovedHours: 15.9,
      priorPaidHours: 0,
      trackedHours: null,
      creditedHours: 9,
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
      trackedHours: 5,
      creditedHours: 5,
      deflateHours: null,
    });
    expect(payout.payableHours).toBe(8);
    expect(payout.newHoursThisShip).toBe(0);
  });
});

describe('newTrackedHours', () => {
  it('is the hours added since the last approved ship', () => {
    expect(newTrackedHours(14, 9.7)).toBe(4.3);
    expect(newTrackedHours(6.4, null)).toBe(6.4);
  });

  it('is never negative, and null when nothing was saved', () => {
    expect(newTrackedHours(8, 9.7)).toBe(0);
    expect(newTrackedHours(null, 3)).toBeNull();
  });
});

describe('hasLargeCountGap', () => {
  it.each([
    ['cownut', 23, 18.99, true],
    ['a big ship a few percent apart', 53.4, 48.56, false],
    ['a small ship under an hour apart', 3.8, 3.1, false],
    ['Robert counting higher', 13.7, 14.45, false],
    ['no count from Robert', 13.7, null, false],
  ])('%s', (_label, trackedHours, creditedHours, expected) => {
    expect(hasLargeCountGap({ trackedHours, creditedHours })).toBe(expected);
  });
});

describe('buildPayoutLines', () => {
  const payout = computePayout({
    reviewerApprovedHours: 36,
    priorPaidHours: 0,
    trackedHours: 36,
    creditedHours: 34.75,
    deflateHours: 2,
  });

  it("explains the deduction, Robert's count and tier 2's change", () => {
    expect(buildPayoutLines({ payout, finalHours: 33, note: null })).toEqual([
      'Hackatime tracked 36h for this ship, and the fraud reviewer deducted 2h, leaving 34h.',
      "Fraud review's own count of the same time was 34h 45min. It treats gaps between heartbeats differently, so hours are paid from Hackatime's count.",
      "2h of the reviewer-approved time is over what Hackatime tracked for this ship after that deduction, so it isn't paid.",
      'The tier 2 reviewer lowered the hours from 34h to 33h.',
    ]);
  });

  it("leaves Robert's count out when both agree", () => {
    const same = computePayout({
      reviewerApprovedHours: 8.9,
      priorPaidHours: 0,
      trackedHours: 8.9,
      creditedHours: 8.88,
      deflateHours: null,
    });
    expect(
      buildPayoutLines({ payout: same, finalHours: 8.9, note: null }),
    ).toEqual([
      'Hackatime tracked 8h 54min for this ship, and the fraud reviewer deducted nothing.',
    ]);
  });

  it('rounds up to a whole hour instead of 60 minutes', () => {
    const [first] = buildPayoutLines({
      payout: { ...payout, trackedHours: 5.9999, deflateHours: null },
      finalHours: 34,
      note: null,
    });
    expect(first).toMatch(/^Hackatime tracked 6h for this ship/);
  });

  it("keeps the old wording for a ship that was capped at Robert's count", () => {
    const old: Partial<typeof payout> = {
      ...payout,
      payableHours: 32.75,
      heldBackHours: 3.25,
    };
    delete old.trackedHours;
    const lines = buildPayoutLines({
      payout: old as typeof payout,
      finalHours: 32.75,
      note: null,
    });
    expect(lines[0]).toMatch(/^Fraud review credited 34h 45min/);
    expect(lines[1]).toMatch(/more than fraud review verified/);
  });
});

describe('tier2HoursProblem', () => {
  const capped = computePayout({
    reviewerApprovedHours: 6.2,
    priorPaidHours: 0,
    trackedHours: 6.73,
    creditedHours: 6.5,
    deflateHours: 1.3,
  });
  const uncapped = computePayout({
    reviewerApprovedHours: 6.2,
    priorPaidHours: 0,
    trackedHours: 20,
    creditedHours: 20,
    deflateHours: null,
  });

  it('allows the payable figure or anything lower', () => {
    expect(tier2HoursProblem(5.43, capped, { canExceedCap: false })).toBeNull();
    expect(tier2HoursProblem(4, capped, { canExceedCap: false })).toBeNull();
    expect(tier2HoursProblem(0, capped, { canExceedCap: false })).toBeNull();
  });

  it('refuses negative or non-numeric hours', () => {
    expect(tier2HoursProblem(-1, capped, { canExceedCap: true })).toMatch(
      /zero or more/,
    );
    expect(tier2HoursProblem(NaN, capped, { canExceedCap: true })).toMatch(
      /zero or more/,
    );
  });

  it('keeps non-admins at or under the payable figure', () => {
    expect(tier2HoursProblem(6, capped, { canExceedCap: false })).toMatch(
      /Hackatime hours allow/,
    );
    expect(tier2HoursProblem(7, uncapped, { canExceedCap: false })).toMatch(
      /reviewer approved/,
    );
  });

  it('lets an admin go higher only with a note', () => {
    expect(
      tier2HoursProblem(6.2, capped, { canExceedCap: true, note: ' ' }),
    ).toMatch(/note/);
    expect(
      tier2HoursProblem(6.2, capped, {
        canExceedCap: true,
        note: 'Hackatime missed a second machine',
      }),
    ).toBeNull();
  });
});
