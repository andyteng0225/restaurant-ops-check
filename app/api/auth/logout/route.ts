import { loadData, saveData } from '@/lib/store';
import { cookies } from 'next/headers';
export async function POST() {
  const jar = await cookies();
  const token = jar.get('session')?.value;
  if (token) { const data = await loadData(); data.sessions = data.sessions.filter((s) => s.token !== token); await saveData(data); }
  jar.set('session', '', { httpOnly: true, path: '/', expires: new Date(0) });
  return Response.json({ ok: true });
}
