import { loadData, saveData, uid } from '@/lib/store';
import { getSessionAccount, requireAssigned, requirePermission } from '@/lib/auth';
export async function POST(req: Request) {
  const acc = await getSessionAccount();
  const r = requireAssigned(acc); if (r instanceof Response) return r;
  const { date, revenue, guests, orders, note } = await req.json().catch(() => ({}));
  if (!date) return Response.json({ error: '請選擇日期' }, { status: 400 });
  const data = await loadData();
  const p = requirePermission(data, r, 'record'); if (p instanceof Response) return p;
  const existing = data.dayRecords.find((x) => x.date === String(date));
  if (existing) {
    existing.revenue = Number(revenue) || 0; existing.guests = Number(guests) || 0; existing.orders = Number(orders) || 0; existing.note = String(note || ''); existing.accountId = r.id; existing.updatedAt = new Date().toISOString();
  } else {
    data.dayRecords.push({ id: uid(), date: String(date), revenue: Number(revenue) || 0, guests: Number(guests) || 0, orders: Number(orders) || 0, note: String(note || ''), accountId: r.id, updatedAt: new Date().toISOString() });
  }
  await saveData(data);
  return Response.json({ ok: true });
}
