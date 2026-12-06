import { flushPromises, mount } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';
import RosterView from '../src/views/RosterView.vue';
import { buildRosterCsv, escapeCsvField, parseRosterCsv, rosterCsvFilename } from '../src/utils/rosterCsv';

const activity = {
  id: 1,
  clubId: 1,
  title: '招新说明会',
  capacity: 10,
  status: 'PUBLISHED',
  derivedStatus: 'REGISTRATION_OPEN',
  registrationStart: '2026-12-01 09:00:00',
  registrationEnd: '2026-12-05 18:00:00',
  eventStart: '2026-12-06 14:00:00',
  location: '教学楼 A301',
  description: '',
  validCount: 7,
  waitlistCount: 2,
};

const columns = ['studentNo', 'username', 'status', 'waitlistSeq', 'createdAt'];

function mountWith(rosterData: { columns: string[]; rows: (string | number | null)[][] }) {
  const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    if (input === '/api/activities') {
      return { ok: true, json: async () => ({ items: [activity], total: 1 }) } as Response;
    }
    if (input === '/api/activities/1/roster') {
      return { ok: true, json: async () => rosterData } as Response;
    }
    return { ok: false, status: 500 } as Response;
  });
  return { wrapper: mount(RosterView), fetchMock };
}

describe('club admin: roster & waitlist (API-011)', () => {
  it('renders table headers strictly in API-011 column order', async () => {
    const { wrapper, fetchMock } = mountWith({
      columns,
      rows: [['2027010101', 'student01', 'ADMITTED', null, '2026-12-01 09:00:03']],
    });
    await flushPromises();

    const headers = wrapper.findAll('[data-testid="roster-table"] th').map((cell) => cell.text());
    expect(headers).toEqual(columns);
    fetchMock.mockRestore();
  });

  it('follows the API column order even when it is not alphabetical', async () => {
    const shuffled = ['createdAt', 'waitlistSeq', 'username', 'status', 'studentNo'];
    const { wrapper, fetchMock } = mountWith({
      columns: shuffled,
      rows: [['2026-12-01 09:00:03', 2, 'student02', 'WAITLISTED', '2027010102']],
    });
    await flushPromises();

    const headers = wrapper.findAll('[data-testid="roster-table"] th').map((cell) => cell.text());
    expect(headers).toEqual(shuffled);
    fetchMock.mockRestore();
  });

  it('shows only WAITLISTED rows in the waitlist tab, ascending by waitlistSeq', async () => {
    const rows: (string | number | null)[][] = [
      ['2027010101', 'student01', 'WAITLISTED', 3, '2026-12-01 09:00:03'],
      ['2027010102', 'student02', 'WAITLISTED', 1, '2026-12-01 09:00:04'],
      ['2027010103', 'student03', 'WAITLISTED', 2, '2026-12-01 09:00:05'],
      ['2027010104', 'student04', 'ADMITTED', null, '2026-12-01 09:00:06'],
    ];
    const { wrapper, fetchMock } = mountWith({ columns, rows });
    await flushPromises();

    await wrapper.get('[data-testid="tab-waitlist"]').trigger('click');

    const seqs = wrapper.findAll('[data-testid="waitlist-seq"]').map((cell) => Number(cell.attributes('data-seq')));
    expect(seqs).toEqual([1, 2, 3]);
    expect(wrapper.findAll('[data-testid="roster-row"]').length).toBe(3);
    fetchMock.mockRestore();
  });

  it('exports a CSV with the exact filename format activity_{id}_{timestamp}.csv', async () => {
    const { wrapper, fetchMock } = mountWith({
      columns,
      rows: [['2027010101', 'student01', 'ADMITTED', null, '2026-12-01 09:00:03']],
    });
    await flushPromises();

    const originalCreate = URL.createObjectURL;
    const originalRevoke = URL.revokeObjectURL;
    URL.createObjectURL = vi.fn(() => 'blob:mock') as unknown as typeof URL.createObjectURL;
    URL.revokeObjectURL = vi.fn() as unknown as typeof URL.revokeObjectURL;
    let downloadName = '';
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      downloadName = this.download;
    });

    await wrapper.get('[data-testid="export-roster"]').trigger('click');

    expect(downloadName).toMatch(/^activity_1_\d{14}\.csv$/);

    click.mockRestore();
    URL.createObjectURL = originalCreate;
    URL.revokeObjectURL = originalRevoke;
    fetchMock.mockRestore();
  });
});

describe('roster CSV utils', () => {
  it('formats the filename as activity_{id}_{YYYYMMDDHHmmss}.csv', () => {
    expect(rosterCsvFilename(1024, new Date(2023, 9, 27, 12, 0, 0))).toBe('activity_1024_20231027120000.csv');
  });

  it('builds CSV with header in column order and escapes fields', () => {
    const csv = buildRosterCsv(['studentNo', 'username', 'status'], [
      ['2027010101', 'student,01', 'ADMITTED'],
    ]);
    expect(csv).toBe('studentNo,username,status\r\n2027010101,"student,01",ADMITTED');
  });

  it('escapes double quotes, newlines and empty values', () => {
    expect(escapeCsvField('a"b')).toBe('"a""b"');
    expect(escapeCsvField('a\nb')).toBe('"a\nb"');
    expect(escapeCsvField(123)).toBe('123');
    expect(escapeCsvField(null)).toBe('');
  });

  it('parses API-011 CSV with quoted fields and empty values as null', () => {
    const parsed = parseRosterCsv('\uFEFFstudentNo,username,status,waitlistSeq,createdAt\r\n2027010101,"student,01",ADMITTED,,\r\n2027010102,student02,WAITLISTED,3,2026-12-01 09:00:03');
    expect(parsed.columns).toEqual(['studentNo', 'username', 'status', 'waitlistSeq', 'createdAt']);
    expect(parsed.rows).toEqual([
      ['2027010101', 'student,01', 'ADMITTED', null, null],
      ['2027010102', 'student02', 'WAITLISTED', '3', '2026-12-01 09:00:03'],
    ]);
  });

  it('round-trips columns and rows through build and parse', () => {
    const rows: (string | number | null)[][] = [
      ['2027010101', 'student,01', 'ADMITTED', null, '2026-12-01 09:00:03'],
      ['2027010102', 'student"02', 'WAITLISTED', 2, '2026-12-01 09:00:04'],
    ];
    expect(parseRosterCsv(buildRosterCsv(columns, rows))).toEqual({ columns, rows: rows.map((row) => row.map((v) => v === null ? null : String(v))) });
  });
});
