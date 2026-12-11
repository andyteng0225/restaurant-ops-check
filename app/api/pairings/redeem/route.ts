import { loadData, saveData, todayStr } from '@/lib/store';
import { getSessionAccount, publicAccount } from '@/lib/auth';

// 未被指派的帳號（pending）輸入 6 位數配對碼，自動取得配對碼上設定的角色。
// 配對碼一次使用，用過即失效；錯誤或已用過顯示明確錯誤，不登出、不跳回登入頁。
export async function POST(req: Request) {
  const acc = await getSessionAccount();
  if (!acc) return Response.json({ error: '未登入' }, { status: 401 });
  if (acc.role !== 'pending') return Response.json({ error: '你的帳號已有權限，不需要配對碼' }, { status: 400 });
  const { code } = await req.json().catch(() => ({}));
  const c = String(code || '').replace(/\D/g, '');
  if (c.length !== 6) return Response.json({ error: '請輸入 6 位數字配對碼' }, { status: 400 });
  const data = await loadData();
  const p = (data.pairings || []).find((x) => x.code === c);
  if (!p) return Response.json({ error: '配對碼錯誤，請確認後再試' }, { status: 400 });
  if (p.usedByAccountId) return Response.json({ error: '此配對碼已使用過，請向老闆索取新的配對碼' }, { status: 400 });
  const me = data.accounts.find((a) => a.id === acc.id);
  if (!me) return Response.json({ error: '找不到帳號' }, { status: 404 });
  me.role = p.role;
  p.usedByAccountId = me.id;
  p.usedAt = todayStr();
  await saveData(data);
  return Response.json({ account: publicAccount(me) });
}
