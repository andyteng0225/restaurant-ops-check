import { loadData, saveData, uid } from '@/lib/store';
import { getSessionAccount, requireAssigned } from '@/lib/auth';
// 範本編輯：僅老闆可操作（設定頁功能）。新增 / 更新（排序、啟用/停用）/ 刪除
export async function POST(req: Request) {
  const acc = await getSessionAccount();
  const r = requireAssigned(acc); if (r instanceof Response) return r;
  if (r.role !== 'owner') return Response.json({ error: '僅老闆可編輯範本' }, { status: 403 });
  const { type, label } = await req.json().catch(() => ({}));
  if (!['open', 'close'].includes(type) || !label) return Response.json({ error: '資料不完整' }, { status: 400 });
  const data = await loadData();
  const list = data.templates[type as 'open' | 'close'];
  list.push({ id: uid(), label: String(label), enabled: true, order: list.length + 1 });
  await saveData(data); return Response.json({ ok: true });
}
export async function PATCH(req: Request) {
  const acc = await getSessionAccount();
  const r = requireAssigned(acc); if (r instanceof Response) return r;
  if (r.role !== 'owner') return Response.json({ error: '僅老闆可編輯範本' }, { status: 403 });
  const { type, id, label, enabled, order } = await req.json().catch(() => ({}));
  const data = await loadData();
  const list = data.templates[type as 'open' | 'close'];
  const item = list.find((x) => x.id === id);
  if (!item) return Response.json({ error: '找不到項目' }, { status: 404 });
  if (label !== undefined) item.label = String(label);
  if (enabled !== undefined) item.enabled = !!enabled;
  if (order !== undefined) item.order = Number(order);
  list.sort((a, b) => a.order - b.order);
  list.forEach((x, i) => (x.order = i + 1));
  await saveData(data); return Response.json({ ok: true });
}
export async function DELETE(req: Request) {
  const acc = await getSessionAccount();
  const r = requireAssigned(acc); if (r instanceof Response) return r;
  if (r.role !== 'owner') return Response.json({ error: '僅老闆可編輯範本' }, { status: 403 });
  const { type, id } = await req.json().catch(() => ({}));
  const data = await loadData();
  const key = type as 'open' | 'close';
  data.templates[key] = data.templates[key].filter((x) => x.id !== id);
  data.templates[key].forEach((x, i) => (x.order = i + 1));
  await saveData(data); return Response.json({ ok: true });
}
