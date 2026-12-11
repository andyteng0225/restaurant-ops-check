import { loadData, todayStr } from '@/lib/store';
import { getSessionAccount, requireOwner } from '@/lib/auth';

// CSV 匯出：GET /api/export?type=dayrecords|checkruns，僅老闆。
// UTF-8 BOM 開頭，Excel 開繁中不亂碼。
function csvCell(v: unknown): string {
  const s = v === null || v === undefined ? '' : String(v);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
function csv(rows: unknown[][]): string {
  return '\uFEFF' + rows.map((row) => row.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

export async function GET(req: Request) {
  const acc = await getSessionAccount();
  const r = requireOwner(acc); if (r instanceof Response) return r;
  const type = new URL(req.url).searchParams.get('type') || '';
  if (!['dayrecords', 'checkruns'].includes(type)) {
    return Response.json({ error: 'type 須為 dayrecords 或 checkruns' }, { status: 400 });
  }
  const data = await loadData();
  let body: string;
  if (type === 'dayrecords') {
    const rows: unknown[][] = [['日期', '營業額', '來客數', '訂單數', '客單價', '交班備註']];
    const sorted = [...data.dayRecords].sort((a, b) => a.date.localeCompare(b.date));
    for (const d of sorted) {
      const avg = d.guests > 0 ? String(Math.round((d.revenue / d.guests) * 100) / 100) : '';
      rows.push([d.date, d.revenue, d.guests, d.orders, avg, d.note]);
    }
    body = csv(rows);
  } else {
    const rows: unknown[][] = [['日期', '類型', '項目', '狀態', '備註', '照片網址', '提交時間']];
    const statusLabel: Record<string, string> = { ok: '正常', issue: '有問題', na: '不適用' };
    const sorted = [...data.checkRuns].sort(
      (a, b) => a.date.localeCompare(b.date) || (a.type === b.type ? 0 : a.type === 'open' ? -1 : 1),
    );
    for (const run of sorted) {
      for (const item of run.items || []) {
        rows.push([
          run.date,
          run.type === 'open' ? '開店' : '打烊',
          item.label,
          statusLabel[item.status] || item.status,
          item.note || '',
          item.photoUrl || '',
          run.submittedAt,
        ]);
      }
    }
    body = csv(rows);
  }
  return new Response(body, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="opencheck-${type}-${todayStr()}.csv"`,
    },
  });
}
