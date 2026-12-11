import crypto from 'crypto';
import { cookies } from 'next/headers';
import { loadData, permissionsFor, roleNameFor, type Account, type PageKey, type StoreData } from './store';

export function hashPassword(password: string, salt: string): string {
  return crypto.scryptSync(password, salt, 64).toString('hex');
}
export function newSalt(): string { return crypto.randomBytes(16).toString('hex'); }
export function newToken(): string { return crypto.randomBytes(32).toString('hex'); }

export async function getSessionAccount(): Promise<Account | null> {
  const jar = await cookies();
  const token = jar.get('session')?.value;
  if (!token) return null;
  const data = await loadData();
  const s = data.sessions.find((x) => x.token === token);
  if (!s || new Date(s.expiresAt).getTime() < Date.now()) return null;
  const acc = data.accounts.find((a) => a.id === s.accountId);
  if (!acc || !acc.active) return null;
  return acc;
}

export function isAssigned(acc: Account | null): acc is Account {
  return !!acc && acc.role !== 'pending' && acc.active;
}
export function requireAssigned(acc: Account | null): Account | Response {
  if (!acc) return Response.json({ error: '未登入' }, { status: 401 });
  if (!acc.active) return Response.json({ error: '帳號已停用' }, { status: 403 });
  if (acc.role === 'pending') return Response.json({ error: '等待老闆指派權限' }, { status: 403 });
  return acc;
}
export function requireOwner(acc: Account | null): Account | Response {
  const r = requireAssigned(acc);
  if (r instanceof Response) return r;
  if (r.role !== 'owner') return Response.json({ error: '僅老闆可執行此操作' }, { status: 403 });
  return r;
}
export function sessionCookie(token: string) {
  const d = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
  return { name: 'session', value: token, httpOnly: true, path: '/', expires: d, sameSite: 'lax' as const, secure: process.env.NODE_ENV === 'production' };
}
export function publicAccount(a: Account, data?: StoreData) {
  return { id: a.id, email: a.email, name: a.name, role: a.role, roleName: data ? roleNameFor(data, a.role) : undefined, permissions: data ? permissionsFor(data, a) : undefined, active: a.active, provider: a.provider || 'email', createdAt: a.createdAt, sortOrder: typeof a.sortOrder === 'number' ? a.sortOrder : null };
}
// 依角色權限擋 API：沒有該頁面權限回 403（老闆全部通過）。
export function requirePermission(data: StoreData, acc: Account, page: PageKey): Account | Response {
  if (!permissionsFor(data, acc).includes(page)) return Response.json({ error: '你的角色沒有此頁面的權限' }, { status: 403 });
  return acc;
}
