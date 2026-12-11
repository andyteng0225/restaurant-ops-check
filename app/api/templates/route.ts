import { loadData, saveData, uid } from '@/lib/store';
import { getSessionAccount, requireAssigned, requirePermission } from '@/lib/auth';
// 範本編輯：依種類分別授權——開店範本需「開店檢查表範本」子權限、打烊範本需「打烊檢查表範本」子權限（老闆全部通過）。新增 / 更新（排序）/ 刪除
export async function POST(req: Request) {
  const acc = await getSessionAccount();
  const r = requireAssigned(acc); if (r instanceof Response) return r;
  const { type, label } = await req.json().catch(() => ({}));
  if (!['open', 'close'].includes(type) || !label) return Response.json({ error: '資料不完整' }, { status: 400 });
  const data = await loadData();
  const p = requirePermission(data, r, type === 'open' ? 'templateOpen' : 'templateClose'); if (p instanceof Response) return p;
  const list = data.templates[type as 'open' | 'close'];
  list.push({ id: uid(), label: String(label), enabled: true, order: list.length + 1 });
  await saveData(data); return Response.json({ ok: true });
}
export async function PATCH(req: Request) {
  const acc = await getSessionAccount();
  const r = requireAssigned(acc); if (r instanceof Response) return r;
  const { type, id, label, enabled, order, orderIds } = await req.json().catch(() => ({}));
  if (!['open', 'close'].includes(type)) return Response.json({ error: '資料不完整' }, { status: 400 });
  const data = await loadData();
  const p = requirePermission(data, r, type === 'open' ? 'templateOpen' : 'templateClose'); if (p instanceof Response) return p;
  const list = data.templates[type as 'open' | 'close'];
  // 整批排序：orderIds 為項目 id 陣列，依序寫入 order；未列入的排後面。
  if (Array.isArray(orderIds)) {
    const ids = orderIds.filter((x: any) => typeof x === 'string');
    if (!ids.length || ids.some((x: string) => !list.some((t) => t.id === x))) {
      return Response.json({ error: '排序資料不正確' }, { status: 400 });
    }
    ids.forEach((tid: string, i: number) => { const t = list.find((x) => x.id === tid); if (t) t.order = i + 1; });
    let next = ids.length + 1;
    for (const t of [...list].sort((a, b) => a.order - b.order)) if (!ids.includes(t.id)) t.order = next++;
    list.sort((a, b) => a.order - b.order);
    await saveData(data); return Response.json({ ok: true });
  }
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
  const { type, id } = await req.json().catch(() => ({}));
  if (!['open', 'close'].includes(type)) return Response.json({ error: '資料不完整' }, { status: 400 });
  const data = await loadData();
  const p = requirePermission(data, r, type === 'open' ? 'templateOpen' : 'templateClose'); if (p instanceof Response) return p;
  const key = type as 'open' | 'close';
  data.templates[key] = data.templates[key].filter((x) => x.id !== id);
  data.templates[key].forEach((x, i) => (x.order = i + 1));
  await saveData(data); return Response.json({ ok: true });
}
