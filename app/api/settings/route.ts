import { loadData, saveData } from '@/lib/store';
import { getSessionAccount, requireOwner } from '@/lib/auth';
// 僅老闆：儲存 Google Client ID / LINE Channel ID / 老闆 LINE 使用者 ID。
// LINE Messaging 權杖只放環境變數，絕不接受或儲存於此（store 為公開存取）。
export async function POST(req: Request) {
  const acc = await getSessionAccount();
  const r = requireOwner(acc); if (r instanceof Response) return r;
  const { googleClientId, lineChannelId, lineOwnerUserId } = await req.json().catch(() => ({}));
  const data = await loadData();
  if (googleClientId !== undefined) data.settings.googleClientId = String(googleClientId).trim();
  if (lineChannelId !== undefined) data.settings.lineChannelId = String(lineChannelId).trim();
  if (lineOwnerUserId !== undefined) data.settings.lineOwnerUserId = String(lineOwnerUserId).trim();
  await saveData(data); return Response.json({ ok: true });
}
