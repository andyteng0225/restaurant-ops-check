import { loadData } from '@/lib/store';
import { getSessionAccount, requireAssigned } from '@/lib/auth';

// 歷史查詢：GET /api/history?date=YYYY-MM-DD，僅店長／老闆。
// 查無資料時各欄位回 null／空陣列，不報錯。
export async function GET(req: Request) {
  const acc = await getSessionAccount();
  const r = requireAssigned(acc); if (r instanceof Response) return r;
  if (r.role !== 'manager' && r.role !== 'owner') {
    return Response.json({ error: '僅店長與老闆可查詢歷史紀錄' }, { status: 403 });
  }
  const date = new URL(req.url).searchParams.get('date') || '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return Response.json({ error: '請提供 date（YYYY-MM-DD）' }, { status: 400 });
  }
  const data = await loadData();
  return Response.json({
    date,
    openRun: data.checkRuns.find((x) => x.type === 'open' && x.date === date) || null,
    closeRun: data.checkRuns.find((x) => x.type === 'close' && x.date === date) || null,
    incidents: data.incidents.filter((x) => x.date === date),
    dayRecord: data.dayRecords.find((x) => x.date === date) || null,
  });
}
