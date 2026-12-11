import { loadData, saveData } from '@/lib/store';
import { getSessionAccount, requireOwner } from '@/lib/auth';
// 僅老闆：指派角色 / 停用帳號
export async function PATCH(req: Request) {
  const acc = await getSessionAccount();
  const r = requireOwner(acc); if (r instanceof Response) return r;
  const { id, role, active } = await req.json().catch(() => ({}));
  const data = await loadData();
  const m = data.accounts.find((a) => a.id === id);
  if (!m) return Response.json({ error: '找不到成員' }, { status: 404 });
  if (m.id === r.id && role && role !== 'owner') return Response.json({ error: '不能變更自己的老闆身分' }, { status: 400 });
  if (role && ['owner', 'manager', 'staff', 'pending'].includes(role)) m.role = role;
  if (active !== undefined) { if (m.id === r.id && active === false) return Response.json({ error: '不能停用自己' }, { status: 400 }); m.active = !!active; }
  await saveData(data); return Response.json({ ok: true });
}

// 僅老闆：刪除成員。不能刪自己；目標是老闆且現場只剩一位老闆時拒絕。
// 刪除後該帳號的所有登入 session 一併失效。
export async function DELETE(req: Request) {
  const acc = await getSessionAccount();
  const r = requireOwner(acc); if (r instanceof Response) return r;
  const { id } = await req.json().catch(() => ({}));
  const data = await loadData();
  const idx = data.accounts.findIndex((a) => a.id === id);
  if (idx < 0) return Response.json({ error: '找不到成員' }, { status: 404 });
  const m = data.accounts[idx];
  if (m.id === r.id) return Response.json({ error: '不能刪除自己' }, { status: 400 });
  if (m.role === 'owner' && data.accounts.filter((a) => a.role === 'owner').length <= 1) {
    return Response.json({ error: '不能刪除唯一的老闆帳號' }, { status: 400 });
  }
  data.accounts.splice(idx, 1);
  data.sessions = data.sessions.filter((s) => s.accountId !== m.id);
  await saveData(data); return Response.json({ ok: true });
}
