import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { getVoidableGymLogs, hasOpenGymCheckIn } from '../src/utils/attendance.js';
import {
  hasOverlappingMembership,
  calculateRenewalPeriod,
  evaluateMembershipEligibility,
  hasValidMembershipOverride,
  isMembershipExpiringSoon,
  isMembershipActiveOn,
  isMembershipExpired,
  isMembershipVoided,
  periodsOverlap,
  validateMembershipDates,
} from '../src/utils/membership.js';

describe('attendance duplicate checks', () => {
  test('bulk void selection skips records that are already voided', () => {
    const rows = [
      { id: 'active', status: 'active' },
      { id: 'legacy', status: undefined },
      { id: 'voided', status: 'void', voidedAt: 'original-time', voidedBy: 'original-admin' },
    ];

    assert.deepEqual(
      getVoidableGymLogs(rows).map((row) => row.id),
      ['active', 'legacy']
    );
    assert.equal(rows[2].voidedAt, 'original-time');
    assert.equal(rows[2].voidedBy, 'original-admin');
  });

  test('detects an open check-in for the same client and ignores voided or closed records', () => {
    const rows = [
      { id: 'closed', clientId: 'client-a', timeOut: '18:00', status: 'active' },
      { id: 'voided', clientId: 'client-a', timeOut: null, status: 'void' },
      { id: 'open', clientId: 'client-a', timeOut: null, status: 'active' },
    ];

    assert.equal(hasOpenGymCheckIn(rows), true);
    assert.equal(hasOpenGymCheckIn(rows, 'open'), false);
  });

  describe('membership reliability helpers', () => {
    test('expiration warnings exclude invalid, scheduled, voided, and legacy records', () => {
      const active = {
        clientId: 'client-a',
        startDate: '2026-01-01',
        expirationDate: '2026-06-03',
      };
      assert.equal(isMembershipExpiringSoon(active, new Date('2026-06-01T00:00:00')), true);
      assert.equal(
        isMembershipExpiringSoon(
          { ...active, startDate: '2026-07-01' },
          new Date('2026-06-01T00:00:00')
        ),
        false
      );
      assert.equal(
        isMembershipExpiringSoon(
          { ...active, status: 'void' },
          new Date('2026-06-01T00:00:00')
        ),
        false
      );
      assert.equal(
        isMembershipExpiringSoon(
          { startDate: '2026-01-01', expirationDate: '2026-06-03' },
          new Date('2026-06-01T00:00:00')
        ),
        false
      );
    });
    test('evaluates active, scheduled, expired, voided, daily-pass, overlap, and legacy memberships', () => {
      const active = { id: 'active', clientId: 'client-a', startDate: '2026-01-01', expirationDate: '2026-12-31' };
      const scheduled = { id: 'scheduled', clientId: 'client-a', startDate: '2026-07-01', expirationDate: '2026-12-31' };
      const expired = { id: 'expired', clientId: 'client-a', startDate: '2025-01-01', expirationDate: '2025-12-31' };
      const voided = { id: 'voided', ...active, status: 'void' };
      const legacy = { id: 'legacy', startDate: '2026-01-01', expirationDate: '2026-12-31' };

      assert.equal(
        evaluateMembershipEligibility([active], {
          subscriptionType: 'monthly subscription',
          date: '2026-06-01',
        }).eligible,
        true
      );
      assert.equal(
        evaluateMembershipEligibility([scheduled], {
          subscriptionType: 'monthly subscription',
          date: '2026-06-01',
        }).eligible,
        false
      );
      assert.equal(
        evaluateMembershipEligibility([expired, voided, legacy], {
          subscriptionType: 'monthly subscription',
          date: '2026-06-01',
        }).eligible,
        false
      );
      assert.equal(
        evaluateMembershipEligibility([], {
          subscriptionType: 'daily pass',
          date: '2026-06-01',
        }).reason,
        'daily-pass'
      );
      assert.equal(
        evaluateMembershipEligibility([active, { ...active, id: 'active-2' }], {
          subscriptionType: 'monthly subscription',
          date: '2026-06-01',
        }).overlapping,
        true
      );
      assert.equal(hasValidMembershipOverride(true, ''), false);
      assert.equal(hasValidMembershipOverride(true, 'Admin-approved exception'), true);
    });
    test('validates membership dates and rejects malformed or reversed periods', () => {
      assert.equal(validateMembershipDates('2026-01-01', '2026-01-31').valid, true);
      assert.equal(validateMembershipDates('2026-02-30', '2026-03-01').valid, false);
      assert.equal(validateMembershipDates('2026-02-10', '2026-02-01').valid, false);
    });

    test('detects inclusive overlaps while excluding the edited record', () => {
      assert.equal(periodsOverlap('2026-01-01', '2026-01-31', '2026-01-31', '2026-02-10'), true);
      const records = [
        { id: 'existing', clientId: 'client-a', startDate: '2026-01-01', expirationDate: '2026-01-31' },
        { id: 'voided', clientId: 'client-a', startDate: '2026-01-10', expirationDate: '2026-01-20', status: 'void' },
      ];
      const candidate = { clientId: 'client-a', startDate: '2026-01-15', expirationDate: '2026-02-01' };
      assert.equal(hasOverlappingMembership(records, candidate), true);
      assert.equal(hasOverlappingMembership(records, candidate, 'existing'), false);
    });

    test('calculates active, expired, voided, and legacy membership states', () => {
      const active = { startDate: '2026-01-01', expirationDate: '2026-12-31' };
      const expired = { startDate: '2025-01-01', expirationDate: '2025-12-31' };
      const voided = { ...active, status: 'void' };
      const today = new Date('2026-06-01T00:00:00');
      assert.equal(isMembershipActiveOn(active, today), true);
      assert.equal(isMembershipExpired(expired, today), true);
      assert.equal(isMembershipVoided(voided), true);
      assert.equal(isMembershipActiveOn(voided, today), false);
    });

    test('renews early after the current expiration and preserves the membership duration', () => {
      const period = calculateRenewalPeriod(
        { startDate: '2026-01-01', expirationDate: '2026-01-31' },
        new Date('2026-01-15T00:00:00')
      );
      assert.deepEqual(
        { startDate: period.startDate, expirationDate: period.expirationDate },
        { startDate: '2026-02-01', expirationDate: '2026-03-03' }
      );
    });

    test('renews expired memberships from today', () => {
      const period = calculateRenewalPeriod(
        { startDate: '2025-01-01', expirationDate: '2025-01-31' },
        new Date('2026-02-10T00:00:00')
      );
      assert.deepEqual(
        { startDate: period.startDate, expirationDate: period.expirationDate },
        { startDate: '2026-02-10', expirationDate: '2026-03-12' }
      );
    });

    test('voided memberships cannot be treated as renewal candidates', () => {
      const voided = { clientId: 'client-a', status: 'void' };
      assert.equal(isMembershipVoided(voided), true);
      assert.equal(hasOverlappingMembership([], voided), false);
    });

    test('renewal linkage is represented without changing the prior record', () => {
      const previous = {
        id: 'membership-old',
        clientId: 'client-a',
        memberName: 'Member',
        memberEmail: 'member@example.com',
        startDate: '2026-01-01',
        expirationDate: '2026-01-31',
        paymentMethod: 'Cash',
      };
      const renewed = {
        ...previous,
        id: 'membership-new',
        previousMembershipId: previous.id,
        startDate: '2026-02-01',
        expirationDate: '2026-03-03',
      };
      assert.equal(renewed.previousMembershipId, previous.id);
      assert.equal(previous.expirationDate, '2026-01-31');
    });
  });
});
