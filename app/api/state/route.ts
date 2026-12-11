import { loadData, getOAuthConfig } from '@/lib/store';
import { getSessionAccount, requireAssigned, publicAccount } from '@/lib/auth';
export async function GET() {
  const acc = await getSessionAccount();
  const r = requireAssigned(acc);
  if (r instanceof Response) return r;
  const data = await loadData();
  const cfg = getOAuthConfig(data);
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  // 依角色過濾資料：員工看不到營運數字與歷史檢查紀錄；店長可看營運紀錄，
  // 但只拿得到今日檢查紀錄，拼不出完整區間分析；老闆拿完整資料。
  const checkRuns = r.role === 'owner' ? data.checkRuns : data.checkRuns.filter((x) => x.date === today);
  const dayRecords = r.role === 'staff' ? [] : data.dayRecords;
  // 成員依老闆排的順序（sortOrder）回傳；尚未排序的新帳號排最後、維持原相對順序。
  const bySortOrder = (list: typeof data.accounts) => list
    .map((a, i) => ({ a, i }))
    .sort((x, y) => ((x.a.sortOrder ?? Number.MAX_SAFE_INTEGER) - (y.a.sortOrder ?? Number.MAX_SAFE_INTEGER)) || (x.i - y.i))
    .map((x) => x.a);
  return Response.json({
    account: publicAccount(r),
    templates: data.templates,
    checkRuns, incidents: data.incidents, dayRecords,
    members: r.role === 'owner' ? bySortOrder(data.accounts).map(publicAccount) : bySortOrder(data.accounts.filter((a) => a.active && a.role !== 'pending')).map(publicAccount),
    settings: r.role === 'owner'
      ? {
          googleClientId: cfg.googleClientId,
          lineChannelId: cfg.lineChannelId,
          lineOwnerUserId: data.settings.lineOwnerUserId || '',
          // 只表示環境變數權杖是否存在，絕不回傳權杖內容。
          lineNotifyConfigured: !!process.env.LINE_MESSAGING_ACCESS_TOKEN,
        }
      : { googleClientId: '', lineChannelId: '', lineOwnerUserId: '', lineNotifyConfigured: false },
    pairings: r.role === 'owner' ? (data.pairings || []) : [],
    // 最近 20 筆通知紀錄（新到舊），僅老闆可見。
    notifications: r.role === 'owner' ? (data.notifications || []).slice(-20).reverse() : [],
  });
}
