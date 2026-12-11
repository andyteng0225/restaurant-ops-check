import { loadData, permissionsFor, uid } from '@/lib/store';
import { getSessionAccount, requireAssigned } from '@/lib/auth';

// 照片上傳：前端先壓縮成 base64 data URL 再 POST { dataUrl }。
// 優先存 Vercel Blob（photos/<uid>.<ext>，公開讀取）；Blob 不可用時（例如本機無憑證）
// 退回 inline：直接把 dataUrl 當 url 回傳，前端照常把 url 存進檢查項目／異狀，
// 照片會以 base64 存在 data.json 裡。正式站有 Blob 憑證時走 blob 路徑。
const MAX_BYTES = Math.floor(1.5 * 1024 * 1024);
const EXT: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

export async function POST(req: Request) {
  const acc = await getSessionAccount();
  const r = requireAssigned(acc); if (r instanceof Response) return r;
  const perms = permissionsFor(await loadData(), r);
  if (!perms.includes('open') && !perms.includes('close') && !perms.includes('incident')) {
    return Response.json({ error: '你的角色沒有上傳照片的權限' }, { status: 403 });
  }
  const { dataUrl } = await req.json().catch(() => ({}));
  if (typeof dataUrl !== 'string') return Response.json({ error: '請提供照片資料' }, { status: 400 });
  const m = dataUrl.match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=\s]+)$/);
  if (!m) return Response.json({ error: '僅支援 JPEG、PNG、WebP 圖片' }, { status: 400 });
  const mime = m[1];
  const buf = Buffer.from(m[2].replace(/\s/g, ''), 'base64');
  if (buf.length === 0) return Response.json({ error: '照片資料為空' }, { status: 400 });
  if (buf.length > MAX_BYTES) return Response.json({ error: '照片太大，請壓縮後再上傳（上限約 1.5MB）' }, { status: 400 });
  try {
    const { put } = await import('@vercel/blob');
    const blob = await put(`photos/${uid()}.${EXT[mime]}`, buf, {
      access: 'public',
      addRandomSuffix: false,
      contentType: mime,
    });
    return Response.json({ ok: true, url: blob.url, storage: 'blob' });
  } catch {
    return Response.json({ ok: true, url: dataUrl, storage: 'inline' });
  }
}
