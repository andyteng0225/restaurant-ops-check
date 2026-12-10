import { loadData, saveData, uid, todayStr } from '@/lib/store';
import { hashPassword, newSalt, newToken, sessionCookie, publicAccount } from '@/lib/auth';
import { cookies } from 'next/headers';
export async function POST(req: Request) {
  const { email, password, name } = await req.json().catch(() => ({}));
  if (!email || !password || !name) return Response.json({ error: '請填寫姓名、Email 與密碼' }, { status: 400 });
  if (String(password).length < 6) return Response.json({ error: '密碼至少 6 碼' }, { status: 400 });
  const data = await loadData();
  const em = String(email).trim().toLowerCase();
  if (data.accounts.some((a) => a.email.toLowerCase() === em)) return Response.json({ error: '此 Email 已註冊' }, { status: 400 });
  const salt = newSalt();
  const isFirst = data.accounts.length === 0;
  const acc = { id: uid(), email: em, name: String(name).trim(), passwordHash: hashPassword(String(password), salt), salt, role: (isFirst ? 'owner' : 'pending') as any, active: true, provider: 'email' as const, createdAt: todayStr() };
  data.accounts.push(acc);
  const token = newToken();
  data.sessions.push({ token, accountId: acc.id, expiresAt: new Date(Date.now() + 30 * 864e5).toISOString() });
  await saveData(data);
  const jar = await cookies(); jar.set(sessionCookie(token));
  return Response.json({ account: publicAccount(acc) });
}
