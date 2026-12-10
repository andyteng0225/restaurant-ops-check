import { getSessionAccount, publicAccount } from '@/lib/auth';
export async function GET() {
  const acc = await getSessionAccount();
  if (!acc) return Response.json({ account: null });
  return Response.json({ account: publicAccount(acc) });
}
