import { loadData, saveData, uid, todayStr } from '@/lib/store';
import { getSessionAccount, requireAssigned } from '@/lib/auth';
export async function POST(req: Request) {
  const acc = await getSessionAccount();
  const r = requireAssigned(acc); if (r instanceof Response) return r;
  const { area, severity, description, date } = await req.json().catch(() => ({}));
  if (!area || !description || !['low', 'medium', 'high'].includes(severity)) return Response.json({ error: '請填寫區域、嚴重程度與描述' }, { status: 400 });
  const data = await loadData();
  const inc = { id: uid(), date: String(date || todayStr()), area: String(area), severity, description: String(description), status: 'open' as const, accountId: r.id, createdAt: new Date().toISOString(), resolvedAt: null };
  data.incidents.push(inc); await saveData(data);
  return Response.json({ ok: true, incident: inc });
}
export async function PATCH(req: Request) {
  const acc = await getSessionAccount();
  const r = requireAssigned(acc); if (r instanceof Response) return r;
  const { id, status } = await req.json().catch(() => ({}));
  if (!id || !['open', 'resolved'].includes(status)) return Response.json({ error: '資料不完整' }, { status: 400 });
  const data = await loadData();
  const inc = data.incidents.find((x) => x.id === id);
  if (!inc) return Response.json({ error: '找不到該異狀' }, { status: 404 });
  inc.status = status; inc.resolvedAt = status === 'resolved' ? new Date().toISOString() : null;
  await saveData(data);
  return Response.json({ ok: true, incident: inc });
}
