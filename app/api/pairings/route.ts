import { loadData, saveData, todayStr } from '@/lib/store';
import { getSessionAccount, requireAssigned, requirePermission } from '@/lib/auth';

// 具「成員管理」子權限者可產生一組 6 位數字配對碼（老闆全部通過；隨機、不重複、一次使用）。
export async function POST(req: Request) {
  const acc = await getSessionAccount();
  const r = requireAssigned(acc); if (r instanceof Response) return r;
  const data = await loadData();
  const p = requirePermission(data, r, 'members'); if (p instanceof Response) return p;
  const { role, name } = await req.json().catch(() => ({}));
  const trimmedName = String(name || '').trim();
  if (!trimmedName) return Response.json({ error: '請填寫成員名稱' }, { status: 400 });
  if (!data.roles.some((x) => x.id === role)) {
    return Response.json({ error: data.roles.length === 0 ? '尚無角色，請先在角色權限設定新增角色' : '請選擇角色' }, { status: 400 });
  }
  const pr: string = role;
  const usedCodes = new Set((data.pairings || []).map((p) => p.code));
  let code = '';
  for (let i = 0; i < 20 && !code; i++) {
    const c = String(Math.floor(100000 + Math.random() * 900000));
    if (!usedCodes.has(c)) code = c;
  }
  if (!code) return Response.json({ error: '配對碼產生失敗，請再試一次' }, { status: 500 });
  const pairing = {
    code, role: pr, name: trimmedName,
    createdBy: r.id, usedByAccountId: null as string | null,
    createdAt: todayStr(), usedAt: null as string | null,
  };
  data.pairings = [...(data.pairings || []), pairing];
  await saveData(data);
  return Response.json({ pairing });
}
