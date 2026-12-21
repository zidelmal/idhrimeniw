import { describe, expect, it } from 'vitest';

import { backupStatus } from '../backup-status';

describe('backupStatus', () => {
  it('counts whole days, also from a full timestamp', () => {
    expect(backupStatus('2026-12-20', '2026-12-20', 5)).toEqual({ kind: 'done', days: 0, remind: false });
    expect(backupStatus('2026-12-01T23:59:00.000Z', '2026-12-13', 5)).toEqual({ kind: 'done', days: 12, remind: false });
  });

  it('crosses month and year ends', () => {
    expect(backupStatus('2026-12-25', '2027-01-05', 1)).toMatchObject({ days: 11 });
  });

  it('reminds from 30 days on', () => {
    expect(backupStatus('2026-11-20', '2026-12-19', 1).remind).toBe(false);
    expect(backupStatus('2026-11-20', '2026-12-20', 1).remind).toBe(true);
  });

  it('never goes negative if the clock moved back', () => {
    expect(backupStatus('2026-12-25', '2026-12-20', 1)).toMatchObject({ days: 0, remind: false });
  });

  it('without a backup, reminds only when there is enough data', () => {
    expect(backupStatus(null, '2026-12-20', 3)).toEqual({ kind: 'never', remind: false });
    expect(backupStatus(null, '2026-12-20', 20)).toEqual({ kind: 'never', remind: true });
  });
});
