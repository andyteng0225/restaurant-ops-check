import { loadData, saveData, sanitizeOwnerPages } from '@/lib/store';
import { getSessionAccount, requireOwner } from '@/lib/auth';
// 僅老闆：儲存 Google Client ID / LINE Channel ID / 老闆 LINE 使用者 ID / 老闆畫面顯示頁面（ownerPages，只控制顯示；成員管理與角色權限設定必帶）。
// LINE Messaging 權杖只放環境變數，絕不接受或儲存於此（store 為公開存取）。
export async function POST(req: Request) {
  const acc = await getSessionAccount();
  const r = requireOwner(acc); if (r instanceof Response) return r;
  const { googleClientId, lineChannelId, lineOwnerUserId, ownerPages } = await req.json().catch(() => ({}));
  const data = await loadData();
  if (googleClientId !== undefined) data.settings.googleClientId = String(googleClientId).trim();
  if (lineChannelId !== undefined) data.settings.lineChannelId = String(lineChannelId).trim();
  if (lineOwnerUserId !== undefined) data.settings.lineOwnerUserId = String(lineOwnerUserId).trim();
  if (ownerPages !== undefined) data.settings.ownerPages = sanitizeOwnerPages(ownerPages);
  await saveData(data); return Response.json({ ok: true });
}
