import { loadData, getOAuthConfig, permissionsFor } from '@/lib/store';
import { getSessionAccount, requireAssigned, publicAccount } from '@/lib/auth';
export async function GET() {
  const acc = await getSessionAccount();
  const r = requireAssigned(acc);
  if (r instanceof Response) return r;
  const data = await loadData();
  const cfg = getOAuthConfig(data);
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  // 依角色權限過濾資料：沒區間分析權限只拿得到今日檢查紀錄；沒營運紀錄權限拿不到 dayRecords；
  // 沒異狀／總覽權限拿不到異狀清單；老闆拿完整資料。
  const perms = permissionsFor(data, r);
  const checkRuns = perms.includes('analysis') ? data.checkRuns : data.checkRuns.filter((x) => x.date === today);
  const dayRecords = perms.includes('record') ? data.dayRecords : [];
  const incidents = (perms.includes('incident') || perms.includes('today')) ? data.incidents : [];
  // 成員依老闆排的順序（sortOrder）回傳；尚未排序的新帳號排最後、維持原相對順序。
  const bySortOrder = (list: typeof data.accounts) => list
    .map((a, i) => ({ a, i }))
    .sort((x, y) => ((x.a.sortOrder ?? Number.MAX_SAFE_INTEGER) - (y.a.sortOrder ?? Number.MAX_SAFE_INTEGER)) || (x.i - y.i))
    .map((x) => x.a);
  return Response.json({
    account: publicAccount(r, data),
    roles: data.roles,
    templates: data.templates,
    checkRuns, incidents, dayRecords,
    // 具「成員管理」子權限者（含老闆）拿得到完整成員清單（含等待指派）；其餘只拿已指派成員（供異狀指派處理人）。
    members: perms.includes('members') ? bySortOrder(data.accounts).map((a) => publicAccount(a, data)) : bySortOrder(data.accounts.filter((a) => a.active && a.role !== 'pending')).map((a) => publicAccount(a, data)),
    settings: r.role === 'owner'
      ? {
          googleClientId: cfg.googleClientId,
          lineChannelId: cfg.lineChannelId,
          lineOwnerUserId: data.settings.lineOwnerUserId || '',
          // 只表示環境變數權杖是否存在，絕不回傳權杖內容。
          lineNotifyConfigured: !!process.env.LINE_MESSAGING_ACCESS_TOKEN,
          ownerPages: data.settings.ownerPages,
        }
      : { googleClientId: '', lineChannelId: '', lineOwnerUserId: '', lineNotifyConfigured: false, ownerPages: [] },
    pairings: perms.includes('members') ? (data.pairings || []) : [],
    // 最近 20 筆通知紀錄（新到舊），僅老闆可見。
    notifications: r.role === 'owner' ? (data.notifications || []).slice(-20).reverse() : [],
  });
}
