import { loadData, getOAuthConfig } from '@/lib/store';
import { getSessionAccount, requireAssigned, publicAccount } from '@/lib/auth';
export async function GET() {
  const acc = await getSessionAccount();
  const r = requireAssigned(acc);
  if (r instanceof Response) return r;
  const data = await loadData();
  const cfg = getOAuthConfig(data);
  return Response.json({
    account: publicAccount(r),
    templates: data.templates,
    checkRuns: data.checkRuns, incidents: data.incidents, dayRecords: data.dayRecords,
    members: r.role === 'owner' ? data.accounts.map(publicAccount) : data.accounts.filter((a) => a.active && a.role !== 'pending').map(publicAccount),
    settings: r.role === 'owner' ? { googleClientId: cfg.googleClientId, lineChannelId: cfg.lineChannelId } : { googleClientId: '', lineChannelId: '' },
    pairings: r.role === 'owner' ? (data.pairings || []) : [],
  });
}
