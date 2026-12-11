import { loadData, saveData, uid, sanitizePermissions } from '@/lib/store';
import { getSessionAccount, requireAssigned, requirePermission } from '@/lib/auth';

// 角色權限設定：具「角色權限設定」子權限者可操作（老闆全部通過）。新增角色／改名／改權限／刪除（所有角色皆可刪，使用中不可刪；老闆角色固定不可刪改）。
export async function POST(req: Request) {
  const acc = await getSessionAccount();
  const r = requireAssigned(acc); if (r instanceof Response) return r;
  const data = await loadData();
  const p = requirePermission(data, r, 'roles'); if (p instanceof Response) return p;
  const { name, permissions } = await req.json().catch(() => ({}));
  const trimmed = String(name || '').trim();
  if (!trimmed) return Response.json({ error: '請填寫角色名稱' }, { status: 400 });
  if (trimmed === '老闆' || data.roles.some((x) => x.name === trimmed)) {
    return Response.json({ error: '已有同名角色' }, { status: 400 });
  }
  const role = { id: 'role-' + uid(), name: trimmed, permissions: sanitizePermissions(permissions), builtin: false };
  data.roles.push(role);
  await saveData(data);
  return Response.json({ ok: true, role });
}
export async function PATCH(req: Request) {
  const acc = await getSessionAccount();
  const r = requireAssigned(acc); if (r instanceof Response) return r;
  const data = await loadData();
  const p = requirePermission(data, r, 'roles'); if (p instanceof Response) return p;
  const { id, name, permissions } = await req.json().catch(() => ({}));
  if (id === 'owner' || id === 'pending') return Response.json({ error: '老闆角色不能修改' }, { status: 400 });
  const role = data.roles.find((x) => x.id === id);
  if (!role) return Response.json({ error: '找不到角色' }, { status: 404 });
  if (name !== undefined) {
    const trimmed = String(name).trim();
    if (!trimmed) return Response.json({ error: '請填寫角色名稱' }, { status: 400 });
    if (trimmed === '老闆' || data.roles.some((x) => x.id !== id && x.name === trimmed)) {
      return Response.json({ error: '已有同名角色' }, { status: 400 });
    }
    role.name = trimmed;
  }
  if (permissions !== undefined) role.permissions = sanitizePermissions(permissions);
  await saveData(data);
  return Response.json({ ok: true, role });
}
export async function DELETE(req: Request) {
  const acc = await getSessionAccount();
  const r = requireAssigned(acc); if (r instanceof Response) return r;
  const data = await loadData();
  const p = requirePermission(data, r, 'roles'); if (p instanceof Response) return p;
  const { id } = await req.json().catch(() => ({}));
  if (id === 'owner' || id === 'pending') return Response.json({ error: '老闆角色不能刪除' }, { status: 400 });
  const role = data.roles.find((x) => x.id === id);
  if (!role) return Response.json({ error: '找不到角色' }, { status: 404 });
  const inUse = data.accounts.filter((a) => a.role === id).length;
  if (inUse > 0) return Response.json({ error: `此角色有 ${inUse} 位成員使用中，請先改派其他角色再刪除` }, { status: 400 });
  const pairingInUse = (data.pairings || []).filter((p) => p.role === id && !p.usedByAccountId).length;
  if (pairingInUse > 0) return Response.json({ error: `此角色有 ${pairingInUse} 組未使用配對碼，請先處理再刪除` }, { status: 400 });
  data.roles = data.roles.filter((x) => x.id !== id);
  await saveData(data);
  return Response.json({ ok: true });
}
