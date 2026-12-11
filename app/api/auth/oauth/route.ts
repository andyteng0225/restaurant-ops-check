import { loadData, saveData, uid, getOAuthConfig } from '@/lib/store';
import { newToken, sessionCookie, publicAccount } from '@/lib/auth';
import { cookies } from 'next/headers';

// POST { provider: 'google'|'line', code, redirectUri }
// 以同一 redirect_uri 向 Google / LINE 換 token，取得 email/name 後建立或登入帳號。
export async function POST(req: Request) {
  const { provider, code, redirectUri } = await req.json().catch(() => ({}));
  if (!provider || !code || !redirectUri) return Response.json({ error: '缺少授權碼' }, { status: 400 });
  const data = await loadData();
  const cfg = getOAuthConfig(data);
  let email = '', name = '', lineUserId = '';
  try {
    if (provider === 'google') {
      const clientId = cfg.googleClientId, secret = process.env.GOOGLE_OAUTH_CLIENT_SECRET || '';
      if (!clientId || !secret) return Response.json({ error: '尚未設定 Google 登入，請老闆先設定' }, { status: 400 });
      const tr = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ code, client_id: clientId, client_secret: secret, redirect_uri: redirectUri, grant_type: 'authorization_code' }) });
      const tj = await tr.json();
      if (!tr.ok || !tj.access_token) return Response.json({ error: 'Google 換取 token 失敗' }, { status: 400 });
      const ur = await fetch('https://openidconnect.googleapis.com/v1/userinfo', { headers: { Authorization: `Bearer ${tj.access_token}` } });
      const u = await ur.json();
      email = u.email || ''; name = u.name || u.email || '';
    } else if (provider === 'line') {
      const clientId = cfg.lineChannelId, secret = process.env.LINE_CHANNEL_SECRET || '';
      if (!clientId || !secret) return Response.json({ error: '尚未設定 LINE 登入，請老闆先設定' }, { status: 400 });
      const tr = await fetch('https://api.line.me/oauth2/v2.1/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: redirectUri, client_id: clientId, client_secret: secret }) });
      const tj = await tr.json();
      if (!tr.ok || !tj.access_token) return Response.json({ error: 'LINE 換取 token 失敗' }, { status: 400 });
      const pr = await fetch('https://api.line.me/v2/profile', { headers: { Authorization: `Bearer ${tj.access_token}` } });
      const p = await pr.json();
      lineUserId = p.userId || ''; name = p.displayName || '';
      if (tj.id_token) { try { const payload = JSON.parse(Buffer.from(String(tj.id_token).split('.')[1], 'base64').toString('utf8')); email = payload.email || ''; if (!name) name = payload.name || ''; } catch {} }
      // LINE 頻道未申請 Email 權限時拿不到 email：以 LINE userId 組成識別用 email，仍可登入。
      if (!email && lineUserId) email = `line-${lineUserId}@line.local`;
      if (!email) return Response.json({ error: 'LINE 帳號未提供 Email，請改用 Email 註冊' }, { status: 400 });
    } else return Response.json({ error: '不支援的登入方式' }, { status: 400 });
  } catch (e) { return Response.json({ error: 'OAuth 換取失敗，請稍後再試' }, { status: 500 }); }
  if (!email) return Response.json({ error: '無法取得 Email' }, { status: 400 });
  const em = email.toLowerCase();
  let acc = lineUserId ? data.accounts.find((a) => a.lineUserId === lineUserId) : undefined;
  if (!acc) acc = data.accounts.find((a) => a.email.toLowerCase() === em);
  if (acc && lineUserId && !acc.lineUserId) acc.lineUserId = lineUserId;
  if (!acc) {
    const isFirst = data.accounts.length === 0;
    acc = { id: uid(), email: em, name: name || em, passwordHash: '', salt: '', role: (isFirst ? 'owner' : 'pending') as any, active: true, provider: provider as any, ...(lineUserId ? { lineUserId } : {}), createdAt: new Date().toISOString().slice(0, 10) };
    data.accounts.push(acc);
  }
  if (!acc.active) return Response.json({ error: '帳號已停用，請聯絡老闆' }, { status: 403 });
  const token = newToken();
  data.sessions.push({ token, accountId: acc.id, expiresAt: new Date(Date.now() + 30 * 864e5).toISOString() });
  await saveData(data);
  const jar = await cookies(); jar.set(sessionCookie(token));
  return Response.json({ account: publicAccount(acc) });
}
