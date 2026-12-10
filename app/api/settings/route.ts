import { loadData, saveData } from '@/lib/store';
import { getSessionAccount, requireOwner } from '@/lib/auth';
// 僅老闆：儲存 Google Client ID / LINE Channel ID
export async function POST(req: Request) {
  const acc = await getSessionAccount();
  const r = requireOwner(acc); if (r instanceof Response) return r;
  const { googleClientId, lineChannelId } = await req.json().catch(() => ({}));
  const data = await loadData();
  if (googleClientId !== undefined) data.settings.googleClientId = String(googleClientId).trim();
  if (lineChannelId !== undefined) data.settings.lineChannelId = String(lineChannelId).trim();
  await saveData(data); return Response.json({ ok: true });
}
