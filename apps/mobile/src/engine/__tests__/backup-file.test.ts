import { describe, expect, it } from 'vitest';

import { backupFileName } from '../backup-file';

describe('backupFileName', () => {
  it('is dated with the local day', () => {
    expect(backupFileName('2026-12-20')).toBe('idhrimeniw-2026-12-20.idhbak');
  });
  it('never overwrites an earlier backup of the same day', () => {
    expect(backupFileName('2026-12-20', ['idhrimeniw-2026-12-20.idhbak'])).toBe('idhrimeniw-2026-12-20-2.idhbak');
    expect(backupFileName('2026-12-20', ['idhrimeniw-2026-12-20.idhbak', 'idhrimeniw-2026-12-20-2.idhbak'])).toBe('idhrimeniw-2026-12-20-3.idhbak');
  });
  it('ignores other days and letter case', () => {
    expect(backupFileName('2026-12-20', ['idhrimeniw-2026-12-19.idhbak'])).toBe('idhrimeniw-2026-12-20.idhbak');
    expect(backupFileName('2026-12-20', ['IDHRIMENIW-2026-12-20.IDHBAK'])).toBe('idhrimeniw-2026-12-20-2.idhbak');
  });
});
