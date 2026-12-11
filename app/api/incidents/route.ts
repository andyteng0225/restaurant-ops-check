import { loadData, saveData, uid, todayStr, type StoreData} from '@/lib/store';
import { getSessionAccount, requireAssigned, requirePermission} from '@/lib/auth';
import { notifyOwner} from '@/lib/notify';

// photoUrl 只接受 https 網址（Blob）或圖片 data URL（inline 退回），長度設上限。
function sanitizePhotoUrl(v: unknown): string | undefined {
if (typeof v!== 'string' ||!v) return undefined;
if (v.length > 2_200_000) return undefined;
if (/^https:\/\//.test(v) || /^data:image\/(jpeg|png|webp);base64,/.test(v)) return v;
return undefined;
}

// assigneeId：null／空字串表示取消指派；有值須為存在且已指派的帳號。
function resolveAssignee(data: StoreData, v: unknown): { ok: true; value: string | null} | { ok: false} {
if (v === null || v === '') return { ok: true, value: null};
const target = data.accounts.find((a) => a.id === String(v));
if (!target ||!target.active || target.role === 'pending') return { ok: false};
return { ok: true, value: target.id};
}

export async function POST(req: Request) {
const acc = await getSessionAccount();
const r = requireAssigned(acc); if (r instanceof Response) return r;
const { area, severity, description, date, photoUrl, assigneeId} = await req.json().catch(() => ({}));
if (!area ||!description || !['low', 'medium', 'high'].includes(severity)) return Response.json({ error: '請填寫區域、嚴重程度與描述'}, { status: 400});
const data = await loadData();
const p = requirePermission(data, r, 'incident'); if (p instanceof Response) return p;
let assignee: string | null = null;
if (assigneeId!== undefined) {
const resolved = resolveAssignee(data, assigneeId);
if (!resolved.ok) return Response.json({ error: '指派對象不存在或尚未指派權限'}, { status: 400});
assignee = resolved.value;
}
const cleanPhotoUrl = sanitizePhotoUrl(photoUrl);
const inc = {
id: uid(),
date: String(date || todayStr()),
area: String(area),
severity,
description: String(description),
status: 'open' as const,
accountId: r.id,
createdAt: new Date().toISOString(),
resolvedAt: null as string | null,
assigneeId: assignee,
...(cleanPhotoUrl? { photoUrl: cleanPhotoUrl}: {}),
};
data.incidents.push(inc);
if (severity === 'high') {
const assigneeName = assignee? data.accounts.find((a) => a.id === assignee)?.name: null;
await notifyOwner(
data,
'incident',
`高嚴重程度異狀回報\n日期：${inc.date}\n區域：${inc.area}\n描述：${inc.description}\n回報者：${r.name}${assigneeName? `\n負責人：${assigneeName}`: ''}`,
);
}
await saveData(data);
return Response.json({ ok: true, incident: inc});
}

export async function PATCH(req: Request) {
const acc = await getSessionAccount();
const r = requireAssigned(acc); if (r instanceof Response) return r;
const body = await req.json().catch(() => ({}));
const { id, status, assigneeId} = body;
if (!id) return Response.json({ error: '資料不完整'}, { status: 400});
if (status!== undefined && !['open', 'in_progress', 'resolved'].includes(status)) {
return Response.json({ error: '狀態須為 open、in_progress 或 resolved'}, { status: 400});
}
if (status === undefined && assigneeId === undefined) {
return Response.json({ error: '資料不完整'}, { status: 400});
}
const data = await loadData();
const p = requirePermission(data, r, 'incident'); if (p instanceof Response) return p;
const inc = data.incidents.find((x) => x.id === id);
if (!inc) return Response.json({ error: '找不到該異狀'}, { status: 404});
if (assigneeId!== undefined) {
const resolved = resolveAssignee(data, assigneeId);
if (!resolved.ok) return Response.json({ error: '指派對象不存在或尚未指派權限'}, { status: 400});
inc.assigneeId = resolved.value;
}
if (status!== undefined) {
inc.status = status;
inc.resolvedAt = status === 'resolved'? new Date().toISOString(): null;
}
await saveData(data);
return Response.json({ ok: true, incident: inc});
}
