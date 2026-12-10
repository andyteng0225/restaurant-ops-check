import { loadData, getOAuthConfig } from '@/lib/store';
export async function GET() {
  const data = await loadData();
  const cfg = getOAuthConfig(data);
  return Response.json({ googleConfigured: !!cfg.googleClientId, lineConfigured: !!cfg.lineChannelId, googleClientId: cfg.googleClientId, lineChannelId: cfg.lineChannelId });
}
