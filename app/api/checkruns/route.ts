import { loadData, saveData, uid, todayStr, type CheckItem} from '@/lib/store';
import { getSessionAccount, requireAssigned, requirePermission} from '@/lib/auth';
import { notifyOwner} from '@/lib/notify';

// photoUrl 只接受 https 網址（Blob）或圖片 data URL（inline 退回），長度設上限。
function sanitizePhotoUrl(v: unknown): string | undefined {
if (typeof v!== 'string' ||!v) return undefined;
if (v.length > 2_200_000) return undefined;
if (/^https:\/\//.test(v) || /^data:image\/(jpeg|png|webp);base64,/.test(v)) return v;
return undefined;
}

export async function POST(req: Request) {
const acc = await getSessionAccount();
const r = requireAssigned(acc); if (r instanceof Response) return r;
const { type, date, items} = await req.json().catch(() => ({}));
if (!['open', 'close'].includes(type) ||!Array.isArray(items)) return Response.json({ error: '資料不完整'}, { status: 400});
const cleanItems: CheckItem[] = items.map((it: any) => {
const item: CheckItem = {
templateId: String(it?.templateId || ''),
label: String(it?.label || ''),
status: ['ok', 'issue', 'na'].includes(it?.status)? it.status: 'na',
note: String(it?.note || ''),
};
const photoUrl = sanitizePhotoUrl(it?.photoUrl);
if (photoUrl) item.photoUrl = photoUrl;
return item;
});
const data = await loadData();
const p = requirePermission(data, r, type); if (p instanceof Response) return p;
const d = String(date || todayStr());
const run = { id: uid(), type, date: d, accountId: r.id, items: cleanItems, submittedAt: new Date().toISOString()};
// 同日同類覆寫為最新一筆
data.checkRuns = data.checkRuns.filter((x) =>!(x.type === type && x.date === d));
data.checkRuns.push(run);
const ok = cleanItems.filter((i) => i.status === 'ok').length;
const issue = cleanItems.filter((i) => i.status === 'issue').length;
const na = cleanItems.filter((i) => i.status === 'na').length;
const applicable = ok + issue;
const rate = applicable > 0? Math.round((ok / applicable) * 100): 100;
await notifyOwner(
data,
'checkrun',
`${type === 'open'? '開店': '打烊'}檢查表已提交\n日期：${d}\n提交者：${r.name}\n完成率：${rate}%（正常 ${ok}、有問題 ${issue}、不適用 ${na}）`,
);
await saveData(data);
return Response.json({ ok: true, run});
}
