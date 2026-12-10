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
