import { loadData, saveData } from '@/lib/store';
import { getSessionAccount, requireAssigned, requirePermission } from '@/lib/auth';
// 具「成員管理」子權限者可操作（老闆全部通過）：指派角色 / 停用帳號 / 儲存成員排序（order 為成員 id 陣列，依序寫入 sortOrder）。非老闆不能變更老闆帳號、不能把成員指派為老闆。
export async function PATCH(req: Request) {
  const acc = await getSessionAccount();
  const r = requireAssigned(acc); if (r instanceof Response) return r;
  const data = await loadData();
  const p = requirePermission(data, r, 'members'); if (p instanceof Response) return p;
  const body = await req.json().catch(() => ({}));
  const { id, role, active, order } = body;
  if (Array.isArray(order)) {
    const ids = order.filter((x: any) => typeof x === 'string');
    if (!ids.length || ids.some((x: string) => !data.accounts.some((a) => a.id === x))) {
      return Response.json({ error: '排序資料不正確' }, { status: 400 });
    }
    ids.forEach((mid: string, i: number) => { const a = data.accounts.find((x) => x.id === mid); if (a) a.sortOrder = i + 1; });
    // 未列入排序的帳號排在後面，維持原相對順序。
    let next = ids.length + 1;
    for (const a of data.accounts) if (!ids.includes(a.id)) a.sortOrder = next++;
    await saveData(data); return Response.json({ ok: true });
  }
  const m = data.accounts.find((a) => a.id === id);
  if (!m) return Response.json({ error: '找不到成員' }, { status: 404 });
  if (r.role !== 'owner' && m.role === 'owner') return Response.json({ error: '不能變更老闆帳號' }, { status: 403 });
  if (r.role !== 'owner' && role === 'owner') return Response.json({ error: '不能把成員指派為老闆' }, { status: 403 });
  if (m.id === r.id && role && role !== 'owner') return Response.json({ error: '不能變更自己的老闆身分' }, { status: 400 });
  if (role) {
    if (m.role === 'owner' && role !== 'owner' && data.accounts.filter((a) => a.role === 'owner').length <= 1) {
      return Response.json({ error: '不能變更唯一老闆的角色' }, { status: 400 });
    }
    if (role === 'pending') return Response.json({ error: '不能把成員改回等待指派權限' }, { status: 400 });
    if (role === 'owner' || data.roles.some((x) => x.id === role)) m.role = role;
    else return Response.json({ error: '角色不存在' }, { status: 400 });
  }
  if (active !== undefined) { if (m.id === r.id && active === false) return Response.json({ error: '不能停用自己' }, { status: 400 }); m.active = !!active; }
  await saveData(data); return Response.json({ ok: true });
}

// 具「成員管理」子權限者可刪除成員（老闆全部通過）。不能刪自己；非老闆不能刪老闆帳號；目標是老闆且現場只剩一位老闆時拒絕。
// 刪除後該帳號的所有登入 session 一併失效。
export async function DELETE(req: Request) {
  const acc = await getSessionAccount();
  const r = requireAssigned(acc); if (r instanceof Response) return r;
  const data = await loadData();
  const p = requirePermission(data, r, 'members'); if (p instanceof Response) return p;
  const { id } = await req.json().catch(() => ({}));
  const idx = data.accounts.findIndex((a) => a.id === id);
  if (idx < 0) return Response.json({ error: '找不到成員' }, { status: 404 });
  const m = data.accounts[idx];
  if (m.id === r.id) return Response.json({ error: '不能刪除自己' }, { status: 400 });
  if (r.role !== 'owner' && m.role === 'owner') return Response.json({ error: '不能刪除老闆帳號' }, { status: 403 });
  if (m.role === 'owner' && data.accounts.filter((a) => a.role === 'owner').length <= 1) {
    return Response.json({ error: '不能刪除唯一的老闆帳號' }, { status: 400 });
  }
  data.accounts.splice(idx, 1);
  data.sessions = data.sessions.filter((s) => s.accountId !== m.id);
  await saveData(data); return Response.json({ ok: true });
}
