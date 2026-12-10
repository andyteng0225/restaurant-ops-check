import { loadData, saveData } from '@/lib/store';
import { hashPassword, newToken, sessionCookie, publicAccount } from '@/lib/auth';
import { cookies } from 'next/headers';
export async function POST(req: Request) {
  const { email, password } = await req.json().catch(() => ({}));
  const data = await loadData();
  const acc = data.accounts.find((a) => a.email.toLowerCase() === String(email || '').trim().toLowerCase());
  if (!acc || !acc.passwordHash || hashPassword(String(password || ''), acc.salt) !== acc.passwordHash) return Response.json({ error: 'Email 或密碼錯誤' }, { status: 401 });
  if (!acc.active) return Response.json({ error: '帳號已停用，請聯絡老闆' }, { status: 403 });
  const token = newToken();
  data.sessions.push({ token, accountId: acc.id, expiresAt: new Date(Date.now() + 30 * 864e5).toISOString() });
  await saveData(data);
  const jar = await cookies(); jar.set(sessionCookie(token));
  return Response.json({ account: publicAccount(acc) });
}
