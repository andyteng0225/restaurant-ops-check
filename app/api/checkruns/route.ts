import { loadData, saveData, uid, todayStr } from '@/lib/store';
import { getSessionAccount, requireAssigned } from '@/lib/auth';
export async function POST(req: Request) {
  const acc = await getSessionAccount();
  const r = requireAssigned(acc); if (r instanceof Response) return r;
  const { type, date, items } = await req.json().catch(() => ({}));
  if (!['open', 'close'].includes(type) || !Array.isArray(items)) return Response.json({ error: '資料不完整' }, { status: 400 });
  const data = await loadData();
  const d = String(date || todayStr());
  const run = { id: uid(), type, date: d, accountId: r.id, items, submittedAt: new Date().toISOString() };
  // 同日同類覆寫為最新一筆
  data.checkRuns = data.checkRuns.filter((x) => !(x.type === type && x.date === d));
  data.checkRuns.push(run);
  await saveData(data);
  return Response.json({ ok: true, run });
}
