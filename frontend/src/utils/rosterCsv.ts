/**
 * 名单 CSV 导出的纯函数工具。
 *
 * 文件名规则（硬约束）：`activity_{活动ID}_{YYYYMMDDHHmmss}.csv`，
 * 时间戳取本地时区（东八区）、精确到秒。
 */

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

/** 生成 YYYYMMDDHHmmss 时间戳（本地时区，精确到秒）。 */
export function formatTimestampForFilename(date: Date = new Date()): string {
  const yyyy = String(date.getFullYear());
  const mm = pad2(date.getMonth() + 1);
  const dd = pad2(date.getDate());
  const hh = pad2(date.getHours());
  const mi = pad2(date.getMinutes());
  const ss = pad2(date.getSeconds());
  return `${yyyy}${mm}${dd}${hh}${mi}${ss}`;
}

/** 生成导出文件名：`activity_{活动ID}_{YYYYMMDDHHmmss}.csv`。 */
export function rosterCsvFilename(activityId: number, date: Date = new Date()): string {
  return `activity_${activityId}_${formatTimestampForFilename(date)}.csv`;
}

/** CSV 字段转义：含逗号、双引号或换行的字段用双引号包裹，内部双引号翻倍。 */
export function escapeCsvField(value: unknown): string {
  const text = value === null || value === undefined ? '' : String(value);
  if (/[",\r\n]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

/** 由 columns + rows 生成 CSV 文本。首行为表头，列顺序与 columns 严格一致。 */
export function buildRosterCsv(columns: string[], rows: (string | number | null)[][]): string {
  const lines = [columns.map(escapeCsvField).join(',')];
  for (const row of rows) {
    lines.push(row.map(escapeCsvField).join(','));
  }
  return lines.join('\r\n');
}

/** 解析单行 CSV 字段（支持双引号包裹与内部双引号翻倍）。 */
function parseCsvLine(line: string): string[] {
  const fields: string[] = [];
  let current = '';
  let quoted = false;
  for (let index = 0; index < line.length; index += 1) {
    const char = line[index];
    if (char === '"') {
      if (quoted && line[index + 1] === '"') {
        current += '"';
        index += 1;
      } else {
        quoted = !quoted;
      }
    } else if (char === ',' && !quoted) {
      fields.push(current);
      current = '';
    } else {
      current += char;
    }
  }
  fields.push(current);
  return fields;
}

/** 解析 API-011 的 CSV 响应为 columns + rows；空字段归一为 null。 */
export function parseRosterCsv(text: string): { columns: string[]; rows: (string | number | null)[][] } {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/).filter((line) => line.length > 0);
  if (lines.length === 0) return { columns: [], rows: [] };
  const columns = parseCsvLine(lines[0]);
  const rows = lines.slice(1).map((line) => parseCsvLine(line).map((value) => (value === '' ? null : value)));
  return { columns, rows };
}
