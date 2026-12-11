'use client';
import { useEffect, useState, useCallback, useRef } from 'react';

type Role = string; // 'owner'／'pending'／角色定義 id（預設 manager、staff 或自訂）
type PageKey = 'today' | 'open' | 'close' | 'incident' | 'record' | 'analysis' | 'members' | 'roles' | 'templateOpen' | 'templateClose';
interface RoleDef { id: string; name: string; permissions: PageKey[]; builtin?: boolean; }
interface Account { id: string; email: string; name: string; role: Role; roleName?: string; permissions?: PageKey[]; active: boolean; provider?: string; sortOrder?: number | null;}
interface TemplateItem { id: string; label: string; enabled: boolean; order: number;}
interface CheckItem { templateId: string; label: string; status: 'ok' | 'issue' | 'na'; note: string; photoUrl?: string;}
interface CheckRun { id: string; type: 'open' | 'close'; date: string; accountId: string; items: CheckItem[]; submittedAt: string;}
interface Incident { id: string; date: string; area: string; severity: 'low' | 'medium' | 'high'; description: string; status: 'open' | 'in_progress' | 'resolved'; createdAt: string; assigneeId?: string | null; photoUrl?: string;}
interface DayRecord { id: string; date: string; revenue: number; guests: number; orders: number; note: string;}
interface Pairing { code: string; role: string; name: string; createdBy: string; usedByAccountId: string | null; createdAt: string; usedAt: string | null;}
interface NotificationEvent { id: string; type: 'checkrun' | 'incident'; message: string; status: 'sent' | 'skipped' | 'failed'; createdAt: string;}
interface StateData { account: Account; templates: { open: TemplateItem[]; close: TemplateItem[]}; checkRuns: CheckRun[]; incidents: Incident[]; dayRecords: DayRecord[]; members: Account[]; roles: RoleDef[]; settings: { googleClientId: string; lineChannelId: string; lineOwnerUserId: string; lineNotifyConfigured: boolean; ownerPages?: PageKey[]}; pairings: Pairing[]; notifications: NotificationEvent[];}

const ROLE_LABEL: Record<string, string> = { owner: '老闆', manager: '店長', staff: '員工', pending: '等待指派權限'};
const PAGE_DEFS: [string, string, string][] = [['today', '今日總覽', '總覽'], ['open', '開店檢查', '開店'], ['close', '打烊檢查', '打烊'], ['incident', '異狀回報', '異狀'], ['record', '營運紀錄', '紀錄'], ['analysis', '區間分析', '分析'], ['settings', '設定', '設定']];
// 設定頁子權限：具任一即可看到「設定」分頁，設定頁只顯示被開放的卡片。
const SETTINGS_KEYS: PageKey[] = ['members', 'roles', 'templateOpen', 'templateClose'];
// 角色權限勾選（分兩組顯示：頁面／設定子功能）。
const PERMISSION_GROUPS: [string, [PageKey, string][]][] = [
['頁面', [['today', '今日總覽'], ['open', '開店檢查'], ['close', '打烊檢查'], ['incident', '異狀回報'], ['record', '營運紀錄'], ['analysis', '區間分析']]],
['設定', [['members', '成員管理'], ['roles', '角色權限設定'], ['templateOpen', '開店檢查表範本'], ['templateClose', '打烊檢查表範本']]],
];
function roleLabel(role: string, roles?: RoleDef[], roleName?: string) {
if (roleName) return roleName;
const def = (roles || []).find((r) => r.id === role);
return def ? def.name : (ROLE_LABEL[role] || role);
}
const SEV_LABEL = { low: '低', medium: '中', high: '高'};
const INCIDENT_STATUS_LABEL: Record<Incident['status'], string> = { open: '未處理', in_progress: '處理中', resolved: '已處理'};
const CHECK_STATUS_LABEL: Record<CheckItem['status'], string> = { ok: '正常', issue: '有問題', na: '不適用'};
const NOTIFY_STATUS_LABEL: Record<NotificationEvent['status'], string> = { sent: '已送出', skipped: '未設定權杖略過', failed: '送出失敗'};
// 客單價 = 營業額 / 來客數；來客 0 回 null（顯示 —）
function avgTicket(revenue: number, guests: number): number | null { return guests > 0 ? revenue / guests : null; }
function fmtAvg(revenue: number, guests: number) { const v = avgTicket(revenue, guests); return v === null ? '—' : `NT$ ${Math.round(v).toLocaleString()}`; }
// 與上週同一天比較：金額/人數增減 + 百分比，漲綠跌紅
function Diff({ cur, prev, unit = '' }: { cur: number | null; prev: number | null | undefined; unit?: string }) {
if (prev === null || prev === undefined) return <span className="muted">無上週資料</span>;
if (cur === null) return <span className="muted">—</span>;
const d = cur - prev;
const pct = prev !== 0 ? `（${d >= 0 ? '+' : ''}${((d / prev) * 100).toFixed(1)}%）` : '';
const cls = d > 0 ? 'diff-up' : d < 0 ? 'diff-down' : 'muted';
const arrow = d > 0 ? '▲' : d < 0 ? '▼' : '—';
return <span className={cls}>{arrow} {d >= 0 ? '+' : '-'}{unit}{Math.abs(Math.round(d)).toLocaleString()}{pct}</span>;
}
function todayLocal() { return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit'}).format(new Date());}
function addDays(dateStr: string, n: number) { const d = new Date(dateStr + 'T00:00:00+08:00'); d.setDate(d.getDate() + n); return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit'}).format(d);}
function dateList(start: string, end: string) { const out: string[] = []; let d = start; while (d <= end) { out.push(d); d = addDays(d, 1); if (out.length > 370) break;} return out;}
async function api(path: string, body?: any, method = 'POST') {
const r = await fetch(path, { method, headers: { 'Content-Type': 'application/json'}, body: body? JSON.stringify(body): undefined});
const j = await r.json().catch(() => ({}));
if (!r.ok) throw new Error(j.error || '操作失敗');
return j;
}

// 照片縮圖（約 72px），點了開大圖 overlay
function PhotoThumb({ url, size = 72 }: { url: string; size?: number }) {
const [open, setOpen] = useState(false);
return (<>
<img src={url} alt="照片" className="photo-thumb" style={{ width: size, height: size }} onClick={() => setOpen(true)} />
{open && <div className="photo-overlay" onClick={() => setOpen(false)}><img src={url} alt="照片大圖" /><span>點任意處關閉</span></div>}
</>);
}

// 共用拍照元件：選圖後 canvas 壓縮（最長邊 1280、JPEG 0.75）再 POST /api/upload
function PhotoPicker({ value, onChange }: { value?: string; onChange: (url: string | undefined) => void }) {
const [uploading, setUploading] = useState(false);
const [err, setErr] = useState('');
async function handleFile(file: File | undefined) {
if (!file) return;
setErr(''); setUploading(true);
try {
const dataUrl = await compressImage(file);
const j = await api('/api/upload', { dataUrl });
if (!j.url) throw new Error('上傳失敗，請再試一次');
onChange(j.url);
} catch (e: any) { setErr(e.message || '照片上傳失敗'); }
finally { setUploading(false); }
}
return (
<div className="photo-picker">
{value && <PhotoThumb url={value} />}
<div>
<label className="photo-btn">
{uploading ? '上傳中…' : value ? '重拍／換照片' : '拍照／選照片'}
<input type="file" accept="image/*" disabled={uploading} style={{ display: 'none' }}
onChange={(e) => { handleFile(e.target.files?.[0]); e.target.value = ''; }} />
</label>
{value && !uploading && <button type="button" className="ghost small" style={{ marginLeft: 6 }} onClick={() => onChange(undefined)}>移除照片</button>}
{uploading && <p className="muted" style={{ margin: '4px 0 0' }}>照片壓縮上傳中，請稍候…</p>}
{err && <p style={{ color: '#dc2626', margin: '4px 0 0' }}>{err}</p>}
</div>
</div>
);
}

async function compressImage(file: File): Promise<string> {
const objUrl = URL.createObjectURL(file);
try {
const img = await new Promise<HTMLImageElement>((resolve, reject) => {
const i = new Image();
i.onload = () => resolve(i);
i.onerror = () => reject(new Error('無法讀取這張照片，請換一張試試'));
i.src = objUrl;
});
const scale = Math.min(1, 1280 / Math.max(img.naturalWidth, img.naturalHeight));
const w = Math.max(1, Math.round(img.naturalWidth * scale));
const h = Math.max(1, Math.round(img.naturalHeight * scale));
const canvas = document.createElement('canvas');
canvas.width = w; canvas.height = h;
const ctx = canvas.getContext('2d');
if (!ctx) throw new Error('照片壓縮失敗，請再試一次');
ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h);
ctx.drawImage(img, 0, 0, w, h);
return canvas.toDataURL('image/jpeg', 0.75);
} finally { URL.revokeObjectURL(objUrl); }
}

export default function Home() {
const [me, setMe] = useState<Account | null>(null);
const [loading, setLoading] = useState(true);
const [tab, setTab] = useState('today');
const [data, setData] = useState<StateData | null>(null);
const [msg, setMsg] = useState('');
const [oauthCfg, setOauthCfg] = useState({ googleConfigured: false, lineConfigured: false, googleClientId: '', lineChannelId: ''});

const loadState = useCallback(async () => {
try {
const j = await fetch('/api/state').then((r) => r.json());
if (j.account) { setData(j); setMe(j.account); return; }
// /api/state 會擋 pending 帳號（403、無 account）：改抓 /api/auth/me，
// 若仍有帳號就停在「等待指派權限」畫面，不要把 me 清掉彈回登入頁。
const m = await fetch('/api/auth/me').then((r) => r.json()).catch(() => ({ account: null }));
if (m.account) { setData(null); setMe(m.account); } else { setData(null); setMe(null); }
} catch { setData(null); }
}, []);

useEffect(() => {
(async () => {
// OAuth 回呼：?code= & state=google|line，用同一 redirect_uri 換 token
const params = new URLSearchParams(window.location.search);
const code = params.get('code'), state = params.get('state');
if (code && (state === 'google' || state === 'line')) {
const redirectUri = window.location.origin + window.location.pathname;
try {
const j = await api('/api/auth/oauth', { provider: state, code, redirectUri});
setMe(j.account); window.history.replaceState({}, '', window.location.pathname);
await loadState();
} catch (e: any) { setMsg(e.message || '第三方登入失敗');}
} else {
const m = await fetch('/api/auth/me').then((r) => r.json()).catch(() => ({ account: null}));
if (m.account) { setMe(m.account); await loadState();} else setMe(null);
}
fetch('/api/auth/oauth-config').then((r) => r.json()).then(setOauthCfg).catch(() => {});
setLoading(false);
})();
}, [loadState]);

if (loading) return <main style={{ maxWidth: 720, margin: '0 auto', padding: 24}}><p>載入中…</p></main>;
if (!me) return <LoginView msg={msg} setMsg={setMsg} oauthCfg={oauthCfg} onDone={async () => { const m = await fetch('/api/auth/me').then((r) => r.json()); if (m.account) { setMe(m.account); await loadState();}}} />;
if (me.role === 'pending') return <PendingView me={me} setMe={setMe} reload={loadState} />;
return <MainView me={me} data={data} tab={tab} setTab={setTab} msg={msg} setMsg={setMsg} reload={loadState} setMe={setMe} />;
}

function PendingView({ me, setMe, reload }: any) {
const [code, setCode] = useState(''); const [err, setErr] = useState(''); const [ok, setOk] = useState('');
async function redeem() {
setErr(''); setOk('');
try {
const j = await api('/api/pairings/redeem', { code });
setOk(`配對成功，已取得「${roleLabel(j.account.role, undefined, j.account.roleName)}」權限，正在進入…`);
await reload();
} catch (e: any) { setErr(e.message); }
}
return (
<main style={{ maxWidth: 720, margin: '0 auto', padding: 24}}>
<h1>開店通 OpenCheck</h1>
<div className="card"><p>嗨，{me.name}</p><p>你的帳號為「等待指派權限」，請等待老闆在設定頁指派角色後再使用。</p>
<p>或者向老闆索取 6 位數配對碼，輸入後即可自動取得權限：</p>
<label>6 位數配對碼</label>
<input value={code} onChange={(e) => { setCode(e.target.value.replace(/\D/g, '').slice(0, 6)); setErr(''); setOk(''); }} inputMode="numeric" placeholder="例如 123456" style={{ marginBottom: 8, letterSpacing: 4, fontSize: 18 }} />
<button className="primary" onClick={redeem}>確認配對</button>
{err && <p style={{ color: '#dc2626'}}>{err}</p>}
{ok && <p style={{ color: '#16a34a'}}>{ok}</p>}
<button className="ghost" onClick={async () => { await api('/api/auth/logout', {}); setMe(null);}}>登出</button></div>
</main>
);
}

function LoginView({ msg, setMsg, oauthCfg, onDone}: any) {
const [mode, setMode] = useState<'login' | 'register'>('login');
const [name, setName] = useState(''); const [email, setEmail] = useState(''); const [password, setPassword] = useState('');
async function submit() {
setMsg('');
try {
if (mode === 'register') await api('/api/auth/register', { name, email, password});
else await api('/api/auth/login', { email, password});
await onDone();
} catch (e: any) { setMsg(e.message);}
}
function oauth(provider: 'google' | 'line') {
const cfg = provider === 'google'? oauthCfg.googleClientId: oauthCfg.lineChannelId;
const configured = provider === 'google'? oauthCfg.googleConfigured: oauthCfg.lineConfigured;
if (!configured ||!cfg) { setMsg(`尚未設定${provider === 'google'? ' Google': ' LINE'}登入，需要老闆先設定（環境變數或設定頁）。`); return;}
const redirectUri = window.location.origin + window.location.pathname;
const url = provider === 'google'
? `https://accounts.google.com/o/oauth2/v2/auth?client_id=${encodeURIComponent(cfg)}&redirect_uri=${encodeURIComponent(redirectUri)}&response_type=code&scope=${encodeURIComponent('openid email profile')}&state=google`
: `https://access.line.me/oauth2/v2.1/authorize?response_type=code&client_id=${encodeURIComponent(cfg)}&redirect_uri=${encodeURIComponent(redirectUri)}&state=line&scope=${encodeURIComponent('profile openid email')}`;
window.location.href = url;
}
return (
<main style={{ maxWidth: 480, margin: '0 auto', padding: 24}}>
<h1>開店通 OpenCheck</h1>
<p className="muted">開店、打烊、異狀與營運紀錄，一站管理。</p>
<div className="card">
<div style={{ display: 'flex', gap: 8, marginBottom: 12}}>
<button className={`ghost ${mode === 'login'? 'active': ''}`} onClick={() => setMode('login')}>登入</button>
<button className="ghost" onClick={() => setMode('register')}>註冊</button>
</div>
{mode === 'register' && <><label>姓名</label><input value={name} onChange={(e) => setName(e.target.value)} placeholder="例如 王小明" style={{ marginBottom: 8}} /></>}
<label>Email</label><input value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" style={{ marginBottom: 8}} />
<label>密碼</label><input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="至少 6 碼" style={{ marginBottom: 12}} />
<button className="primary" onClick={submit}>{mode === 'register'? '註冊（第一位註冊者為老闆）': '登入'}</button>
{msg && <p style={{ color: '#dc2626'}}>{msg}</p>}
<hr style={{ margin: '16px 0'}} />
<button className="ghost" style={{ width: '100%', marginBottom: 8, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8}} onClick={() => oauth('google')}><svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" style={{ flexShrink: 0 }}><path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"/><path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"/><path fill="#FBBC05" d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"/><path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09C6.22 6.86 8.87 4.75 12 4.75z"/></svg>Google 登入{!oauthCfg.googleConfigured? ' — 尚未設定': ''}</button>
<button className="ghost" style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8}} onClick={() => oauth('line')}><svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" style={{ flexShrink: 0 }}><rect width="24" height="24" rx="5" fill="#06C755"/><path fill="#fff" d="M12 4.5c-4.6 0-8.3 2.9-8.3 6.4 0 2 1.2 3.8 3 4.9l-.7 2.7 2.9-1.6c.7.2 1.4.3 2.1.3 4.6 0 8.3-2.9 8.3-6.4S16.6 4.5 12 4.5z"/><text x="12" y="13.4" textAnchor="middle" fontSize="6" fontWeight="700" fill="#06C755" fontFamily="Arial, sans-serif">LINE</text></svg>LINE 登入{!oauthCfg.lineConfigured? ' — 尚未設定': ''}</button>
<p className="muted">Google / LINE 尚未設定時，按鈕會提示需要老闆先設定。</p>
</div>
</main>
);
}

function NavIcon({ k }: { k: string }) {
const p = { fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
const paths: Record<string, any> = {
today: <><rect x="3" y="4" width="18" height="18" rx="3" /><path d="M16 2v4M8 2v4M3 10h18" /></>,
open: <><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></>,
close: <path d="M21 12.8A9 9 0 1 1 11.2 3 7 7 0 0 0 21 12.8z" />,
incident: <><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" /><path d="M12 9v4M12 17h.01" /></>,
record: <><rect x="5" y="3" width="14" height="18" rx="2" /><path d="M9 8h6M9 12h6M9 16h4" /></>,
analysis: <><path d="M6 20v-6M12 20V8M18 20V4" /><path d="M3 20h18" /></>,
settings: <><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.7 1.7 0 0 0-1.87-.34 1.7 1.7 0 0 0-1 1.55V21a2 2 0 1 1-4 0v-.09a1.7 1.7 0 0 0-1-1.55 1.7 1.7 0 0 0-1.87.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.7 1.7 0 0 0 4.6 15a1.7 1.7 0 0 0-1.55-1H3a2 2 0 1 1 0-4h.09A1.7 1.7 0 0 0 4.6 9a1.7 1.7 0 0 0-.34-1.87l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.7 1.7 0 0 0 9 4.6a1.7 1.7 0 0 0 1-1.55V3a2 2 0 1 1 4 0v.09a1.7 1.7 0 0 0 1 1.55 1.7 1.7 0 0 0 1.87-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.7 1.7 0 0 0 19.4 9c.24.6.86 1 1.55 1H21a2 2 0 1 1 0 4h-.09a1.7 1.7 0 0 0-1.51 1z" /></>,
};
return <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true" style={{ flexShrink: 0 }} {...p}>{paths[k]}</svg>;
}

function MainView({ me, data, tab, setTab, msg, setMsg, reload, setMe}: any) {
const today = todayLocal();
const todayRecord = data?.dayRecords.find((r: DayRecord) => r.date === today);
const openRun = data?.checkRuns.find((r: CheckRun) => r.type === 'open' && r.date === today);
const closeRun = data?.checkRuns.find((r: CheckRun) => r.type === 'close' && r.date === today);
const openIncidents = data?.incidents.filter((i: Incident) => i.status !== 'resolved') || [];
const prevWeekRecord = data?.dayRecords.find((r: DayRecord) => r.date === addDays(today, -7));
function rate(run?: CheckRun) { if (!run ||!run.items.length) return null; const done = run.items.filter((i) => i.status!== 'na').length; const ok = run.items.filter((i) => i.status === 'ok').length; return { done, total: run.items.length, pct: Math.round((ok / Math.max(1, run.items.filter((i) => i.status!== 'na').length)) * 100)};}
const or = rate(openRun), cr = rate(closeRun);
const isOwner = me.role === 'owner';
const perms: PageKey[] = me.permissions || (isOwner ? ['today', 'open', 'close', 'incident', 'record', 'analysis', ...SETTINGS_KEYS] : ['today', 'open', 'close', 'incident']);
// 導覽依角色權限顯示；老闆維持既有四頁。沒開放的頁面不出現。
// 老闆導覽依角色權限設定裡「老闆」列的勾選顯示（只控制顯示，後端權限完整）；設定分頁因成員管理／角色權限設定必帶而永遠存在。
const ownerPages: PageKey[] = data?.settings?.ownerPages || ['today', 'record', 'analysis', 'members', 'roles', 'templateOpen', 'templateClose'];
const tabs: [string, string, string][] = PAGE_DEFS.filter(([k]) => k === 'settings'
  ? (isOwner || SETTINGS_KEYS.some((sk) => perms.includes(sk)))
  : (isOwner ? ownerPages.includes(k as PageKey) : perms.includes(k as PageKey)));
const activeTab = tabs.some(([k]) => k === tab) ? tab : (tabs[0]?.[0] || 'today');
const canSeeRevenue = isOwner ? ownerPages.includes('record') : perms.includes('record');
return (
<main className="app-main">
<header className="app-header">
<div className="brand"><span className="brand-mark"><svg width="34" height="34" viewBox="0 0 32 32" aria-hidden="true"><rect width="32" height="32" rx="9" fill="#b45309" /><path d="M9 16.5 13.5 21 23 11" stroke="#fff" strokeWidth="3" fill="none" strokeLinecap="round" strokeLinejoin="round" /></svg></span><span><span className="brand-name">開店通 OpenCheck</span><span className="brand-sub">餐廳每日營運查核</span></span></div>
<div className="user-area">
<span className="user-chip"><span className="user-name">{me.name}</span><span className="role-badge">{roleLabel(me.role, data?.roles, me.roleName)}</span></span>
<button className="ghost small logout-btn" onClick={async () => { await api('/api/auth/logout', {}); setMe(null);}}>登出</button>
</div>
</header>
<nav className="top-nav">{tabs.map(([k, label]) => <button key={k} className={activeTab === k? 'active': ''} onClick={() => { setTab(k); setMsg('');}}><NavIcon k={k} />{label}</button>)}</nav>
{msg && <p style={{ color: '#dc2626'}}>{msg}</p>}
{activeTab === 'today' && (
<div>
<div className="stat-grid">
<div className="card"><div className="muted">開店完成率</div><div className="stat">{or? `${or.pct}%`: '未提交'}</div><div className="muted">{or? `${or.done}/${or.total} 項已檢查`: '今日尚未提交開店檢查表'}</div></div>
<div className="card"><div className="muted">打烊完成率</div><div className="stat">{cr? `${cr.pct}%`: '未提交'}</div><div className="muted">{cr? `${cr.done}/${cr.total} 項已檢查`: '今日尚未提交打烊檢查表'}</div></div>
{canSeeRevenue && <div className="card"><div className="muted">今日營業額</div><div className="stat">NT$ {(todayRecord?.revenue || 0).toLocaleString()}</div><div className="muted">來客 {todayRecord?.guests || 0} 人 · 訂單 {todayRecord?.orders || 0} 筆</div><div className="muted">客單價 {todayRecord ? fmtAvg(todayRecord.revenue, todayRecord.guests) : '—'}</div><div className="muted">營業額較上週同一天 {todayRecord ? <Diff cur={todayRecord.revenue} prev={prevWeekRecord?.revenue} unit="NT$ " /> : '今日尚無紀錄'}</div></div>}
<div className="card"><div className="muted">未處理異狀</div><div className="stat">{openIncidents.length} 件</div><div className="muted">{openIncidents.filter((i: Incident) => i.severity === 'high').length} 件高嚴重程度</div></div>
</div>
{isOwner && openIncidents.length > 0 && <div className="card"><h3>未處理異狀提醒</h3>{openIncidents.slice(0, 5).map((i: Incident) => <p key={i.id}>{i.area} — {i.description}（{i.date}）</p>)}</div>}
</div>
)}
{(activeTab === 'open' || activeTab === 'close') && data && <ChecklistView type={activeTab} data={data} reload={reload} setMsg={setMsg} />}
{activeTab === 'incident' && data && <IncidentView data={data} reload={reload} setMsg={setMsg} />}
{activeTab === 'record' && data && <RecordView data={data} reload={reload} setMsg={setMsg} />}
{activeTab === 'analysis' && data && <AnalysisView data={data} />}
{activeTab === 'settings' && data && <SettingsView me={me} data={data} reload={reload} setMsg={setMsg} />}
<nav className="bottom-nav">{tabs.map(([k, label, short]) => <button key={k} className={activeTab === k? 'active': ''} onClick={() => { setTab(k); setMsg('');}}><NavIcon k={k} /><span>{short}</span></button>)}</nav>
</main>
);
}

function ChecklistView({ type, data, reload, setMsg}: any) {
const today = todayLocal();
const templates: TemplateItem[] = (data.templates[type] || []).filter((t: TemplateItem) => t.enabled).sort((a: TemplateItem, b: TemplateItem) => a.order - b.order);
const existing: CheckRun | undefined = data.checkRuns.find((r: CheckRun) => r.type === type && r.date === today);
const [items, setItems] = useState<CheckItem[]>(() => templates.map((t) => { const ex = existing?.items.find((i: CheckItem) => i.templateId === t.id); return ex || { templateId: t.id, label: t.label, status: 'ok' as const, note: ''};}));
// 範本變更時若尚未提交，同步項目
useEffect(() => { setItems(templates.map((t) => existing?.items.find((i: CheckItem) => i.templateId === t.id) || { templateId: t.id, label: t.label, status: 'ok' as const, note: '' })); }, [type]);
async function submit() {
try { await api('/api/checkruns', { type, date: today, items}); setMsg('已提交今日' + (type === 'open'? '開店': '打烊') + '檢查表'); await reload();} catch (e: any) { setMsg(e.message);}
}
return (
<div className="card">
<h2>{type === 'open'? '開店檢查表': '打烊檢查表'} · {today}</h2>
{existing && <p className="muted">今日已提交，可重新提交覆寫。</p>}
{items.map((it, idx) => (
<div key={it.templateId} style={{ borderTop: '1px solid #eee', padding: '12px 0'}}>
<p style={{ margin: '0 0 8px'}}>{idx + 1}. {it.label}</p>
<div style={{ display: 'flex', gap: 6, marginBottom: 8}}>
{([['ok', '正常'], ['issue', '有問題'], ['na', '不適用']] as const).map(([v, l]) => (
<button key={v} className={`status-btn ${it.status === v? 'on-' + v: ''}`} onClick={() => setItems(items.map((x, i) => i === idx? {...x, status: v}: x))}>{l}</button>
))}
</div>
<input placeholder="備註（選填）" value={it.note} onChange={(e) => setItems(items.map((x, i) => i === idx? {...x, note: e.target.value}: x))} />
{(it.status === 'issue' || it.photoUrl) && <div style={{ marginTop: 8 }}><div className="muted" style={{ marginBottom: 4 }}>問題照片</div><PhotoPicker value={it.photoUrl} onChange={(url) => setItems((prev: CheckItem[]) => prev.map((x, i) => i === idx ? { ...x, photoUrl: url } : x))} /></div>}
</div>
))}
<button className="primary" onClick={submit} style={{ marginTop: 12}}>提交{type === 'open'? '開店': '打烊'}檢查表</button>
</div>
);
}

function IncidentView({ data, reload, setMsg}: any) {
const [area, setArea] = useState('內場'); const [severity, setSeverity] = useState('medium'); const [desc, setDesc] = useState('');
const [photoUrl, setPhotoUrl] = useState<string | undefined>(undefined);
const [assigneeId, setAssigneeId] = useState('');
const assignees: Account[] = (data.members || []).filter((m: Account) => m.role !== 'pending' && m.active);
const memberName = (id?: string | null) => id ? (data.members.find((m: Account) => m.id === id)?.name || '未知成員') : '未指派';
async function submit() {
try { await api('/api/incidents', { area, severity, description: desc, date: todayLocal(), ...(photoUrl ? { photoUrl } : {}), assigneeId: assigneeId || null }); setDesc(''); setPhotoUrl(undefined); setAssigneeId(''); setMsg('異狀已回報'); await reload();} catch (e: any) { setMsg(e.message);}
}
async function patchIncident(id: string, patch: any) {
try { await api('/api/incidents', { id, ...patch }, 'PATCH'); await reload(); } catch (e: any) { setMsg(e.message); }
}
return (
<div>
<div className="card"><h2>回報異狀</h2>
<label>區域</label><select value={area} onChange={(e) => setArea(e.target.value)} style={{ marginBottom: 8}}>{['內場', '外場', '櫃檯', '洗手間', '倉庫', '其他'].map((a) => <option key={a}>{a}</option>)}</select>
<label>嚴重程度</label><select value={severity} onChange={(e) => setSeverity(e.target.value)} style={{ marginBottom: 8}}><option value="low">低</option><option value="medium">中</option><option value="high">高</option></select>
<label>處理人</label><select value={assigneeId} onChange={(e) => setAssigneeId(e.target.value)} style={{ marginBottom: 8}}><option value="">未指派</option>{assignees.map((m) => <option key={m.id} value={m.id}>{m.name}（{roleLabel(m.role, data.roles, m.roleName)}）</option>)}</select>
<label>描述</label><textarea value={desc} onChange={(e) => setDesc(e.target.value)} rows={3} placeholder="請描述異狀…" style={{ marginBottom: 8}} />
<label>照片（選填）</label><div style={{ marginBottom: 8 }}><PhotoPicker value={photoUrl} onChange={setPhotoUrl} /></div>
<button className="primary" onClick={submit}>送出回報</button>
</div>
<div className="card"><h3>異狀清單</h3>
{data.incidents.length === 0 && <p className="muted">目前沒有異狀紀錄。</p>}
{[...data.incidents].reverse().map((i: Incident) => (
<div key={i.id} style={{ borderTop: '1px solid #eee', padding: '10px 0'}}>
<span className={`badge sev-${i.severity}`}>{SEV_LABEL[i.severity]}</span> <b>{i.area}</b> · {i.date} · {INCIDENT_STATUS_LABEL[i.status]} · 處理人：{memberName(i.assigneeId)}
<p style={{ margin: '6px 0'}}>{i.description}</p>
{i.photoUrl && <div style={{ marginBottom: 8 }}><PhotoThumb url={i.photoUrl} /></div>}
<div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
<label className="muted">狀態</label>
<select value={i.status} onChange={(e) => patchIncident(i.id, { status: e.target.value })} style={{ width: 'auto' }}>
<option value="open">未處理</option><option value="in_progress">處理中</option><option value="resolved">已處理</option>
</select>
<label className="muted">處理人</label>
<select value={i.assigneeId || ''} onChange={(e) => patchIncident(i.id, { assigneeId: e.target.value || null })} style={{ width: 'auto' }}>
<option value="">未指派</option>
{assignees.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
{i.assigneeId && !assignees.some((m) => m.id === i.assigneeId) && <option value={i.assigneeId}>{memberName(i.assigneeId)}</option>}
</select>
</div>
</div>
))}
</div>
</div>
);
}

function HistoryRun({ title, run }: { title: string; run: CheckRun | null }) {
if (!run) return <div><h4 style={{ margin: '12px 0 4px' }}>{title}</h4><p className="muted">無紀錄</p></div>;
return (<div><h4 style={{ margin: '12px 0 4px' }}>{title}</h4>
{run.items.map((it, idx) => (
<div key={it.templateId || idx} style={{ borderTop: '1px solid #f0ece2', padding: '6px 0' }}>
<span className={`badge ${it.status === 'issue' ? 'sev-high' : it.status === 'ok' ? 'sev-low' : ''}`}>{CHECK_STATUS_LABEL[it.status]}</span> {it.label}
{it.note && <span className="muted"> · {it.note}</span>}
{it.photoUrl && <div style={{ marginTop: 6 }}><PhotoThumb url={it.photoUrl} /></div>}
</div>))}
</div>);
}

function RecordView({ data, reload, setMsg}: any) {
const today = todayLocal();
const [date, setDate] = useState(today); const [revenue, setRevenue] = useState(''); const [guests, setGuests] = useState(''); const [orders, setOrders] = useState(''); const [note, setNote] = useState('');
useEffect(() => { const r = data.dayRecords.find((x: DayRecord) => x.date === date); if (r) { setRevenue(String(r.revenue)); setGuests(String(r.guests)); setOrders(String(r.orders)); setNote(r.note);} else { setRevenue(''); setGuests(''); setOrders(''); setNote('');}}, [date]);
async function submit() {
try { await api('/api/dayrecords', { date, revenue: Number(revenue) || 0, guests: Number(guests) || 0, orders: Number(orders) || 0, note}); setMsg('營運紀錄已儲存'); await reload();} catch (e: any) { setMsg(e.message);}
}
const curRev = Number(revenue) || 0, curGuests = Number(guests) || 0;
const hasCur = revenue !== '' || guests !== '' || orders !== '';
const prevWeek = data.dayRecords.find((r: DayRecord) => r.date === addDays(date, -7));
// 歷史紀錄查詢
const [histDate, setHistDate] = useState(today);
const [hist, setHist] = useState<any>(null);
const [histLoading, setHistLoading] = useState(false);
const [histErr, setHistErr] = useState('');
async function queryHistory(d: string) {
setHistDate(d); setHistLoading(true); setHistErr('');
try {
const r = await fetch(`/api/history?date=${encodeURIComponent(d)}`);
const j = await r.json().catch(() => ({}));
if (!r.ok) throw new Error(j.error || '查詢失敗');
setHist(j);
} catch (e: any) { setHist(null); setHistErr(e.message || '查詢失敗'); }
finally { setHistLoading(false); }
}
const quickDates: string[] = Array.from(new Set<string>([...data.dayRecords.map((r: DayRecord) => r.date), ...data.incidents.map((i: Incident) => i.date)])).sort().reverse().slice(0, 14);
const histEmpty = hist && !hist.openRun && !hist.closeRun && (!hist.incidents || hist.incidents.length === 0) && !hist.dayRecord;
const memberName = (id?: string | null) => id ? (data.members.find((m: Account) => m.id === id)?.name || '未知成員') : '未指派';
return (
<div>
<div className="card"><h2>營運紀錄</h2>
<label>日期</label><input type="date" value={date} onChange={(e) => setDate(e.target.value)} style={{ marginBottom: 8}} />
<label>營業額（NT$）</label><input type="number" value={revenue} onChange={(e) => setRevenue(e.target.value)} style={{ marginBottom: 8}} />
<label>來客數</label><input type="number" value={guests} onChange={(e) => setGuests(e.target.value)} style={{ marginBottom: 8}} />
<label>訂單數</label><input type="number" value={orders} onChange={(e) => setOrders(e.target.value)} style={{ marginBottom: 8}} />
<label>交班備註</label><textarea value={note} onChange={(e) => setNote(e.target.value)} rows={3} style={{ marginBottom: 8}} />
<button className="primary" onClick={submit}>儲存紀錄</button>
<div style={{ marginTop: 12, borderTop: '1px solid #eee', paddingTop: 10 }}>
<p style={{ margin: '4px 0' }}>客單價（營業額 ÷ 來客數）：<b>{hasCur ? fmtAvg(curRev, curGuests) : '—'}</b></p>
<p className="muted" style={{ margin: '4px 0' }}>與上週同一天（{addDays(date, -7)}）比較{!prevWeek ? '：無上週資料' : ''}</p>
{prevWeek && hasCur && <>
<p style={{ margin: '4px 0' }}>營業額 <Diff cur={curRev} prev={prevWeek.revenue} unit="NT$ " /></p>
<p style={{ margin: '4px 0' }}>來客數 <Diff cur={curGuests} prev={prevWeek.guests} /></p>
<p style={{ margin: '4px 0' }}>客單價 <Diff cur={avgTicket(curRev, curGuests)} prev={avgTicket(prevWeek.revenue, prevWeek.guests)} unit="NT$ " /></p>
</>}
{prevWeek && !hasCur && <p className="muted" style={{ margin: '4px 0' }}>上週營業額 NT$ {prevWeek.revenue.toLocaleString()} · 來客 {prevWeek.guests} 人 · 客單價 {fmtAvg(prevWeek.revenue, prevWeek.guests)}（輸入今日數字後顯示增減）</p>}
</div>
</div>
<div className="card"><h3>近期紀錄</h3>
{data.dayRecords.length === 0 && <p className="muted">目前沒有營運紀錄。</p>}
{[...data.dayRecords].sort((a: DayRecord, b: DayRecord) => b.date.localeCompare(a.date)).slice(0, 14).map((r: DayRecord) => {
const pw = data.dayRecords.find((x: DayRecord) => x.date === addDays(r.date, -7));
return (<div key={r.id} style={{ borderTop: '1px solid #eee', padding: '8px 0' }}>
<p style={{ margin: '2px 0' }}>{r.date} — NT$ {r.revenue.toLocaleString()} · {r.guests} 人 · {r.orders} 筆 · 客單價 {fmtAvg(r.revenue, r.guests)}{r.note ? ` · ${r.note}` : ''}</p>
<p className="muted" style={{ margin: '2px 0' }}>較上週同一天：營業額 <Diff cur={r.revenue} prev={pw?.revenue} unit="NT$ " />{pw && <> · 來客 <Diff cur={r.guests} prev={pw.guests} /> · 客單價 <Diff cur={avgTicket(r.revenue, r.guests)} prev={avgTicket(pw.revenue, pw.guests)} unit="NT$ " /></>}</p>
</div>);
})}
</div>
<div className="card"><h3>歷史紀錄查詢</h3>
<div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
<input type="date" value={histDate} onChange={(e) => setHistDate(e.target.value)} style={{ flex: 1, minWidth: 160 }} />
<button className="ghost" onClick={() => queryHistory(histDate)} disabled={histLoading}>{histLoading ? '查詢中…' : '查詢'}</button>
</div>
{quickDates.length > 0 && <div style={{ marginTop: 10 }}><span className="muted">近期日期：</span><div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 4 }}>{quickDates.map((d) => <button key={d} className={`ghost small ${hist?.date === d ? 'active-chip' : ''}`} onClick={() => queryHistory(d)}>{d}</button>)}</div></div>}
{histErr && <p style={{ color: '#dc2626' }}>{histErr}</p>}
{hist && histEmpty && <p className="muted" style={{ marginTop: 12 }}>{hist.date} 這天還沒有任何紀錄（開店／打烊檢查、異狀、營運紀錄都沒有），換一天查查看。</p>}
{hist && !histEmpty && <div style={{ marginTop: 8 }}>
<HistoryRun title={`開店檢查（${hist.date}）`} run={hist.openRun} />
<HistoryRun title={`打烊檢查（${hist.date}）`} run={hist.closeRun} />
<h4 style={{ margin: '12px 0 4px' }}>異狀</h4>
{(!hist.incidents || hist.incidents.length === 0) ? <p className="muted">無異狀紀錄</p> : hist.incidents.map((i: Incident) => (
<div key={i.id} style={{ borderTop: '1px solid #f0ece2', padding: '6px 0' }}>
<span className={`badge sev-${i.severity}`}>{SEV_LABEL[i.severity]}</span> <b>{i.area}</b> · {INCIDENT_STATUS_LABEL[i.status]} · 處理人：{memberName(i.assigneeId)}
<p style={{ margin: '4px 0' }}>{i.description}</p>
{i.photoUrl && <PhotoThumb url={i.photoUrl} />}
</div>))}
<h4 style={{ margin: '12px 0 4px' }}>營運紀錄</h4>
{hist.dayRecord ? <p style={{ margin: '4px 0' }}>營業額 NT$ {hist.dayRecord.revenue.toLocaleString()} · 來客 {hist.dayRecord.guests} 人 · 訂單 {hist.dayRecord.orders} 筆 · 客單價 {fmtAvg(hist.dayRecord.revenue, hist.dayRecord.guests)}{hist.dayRecord.note ? ` · ${hist.dayRecord.note}` : ''}</p> : <p className="muted">無營運紀錄</p>}
</div>}
</div>
</div>
);
}

function AnalysisView({ data}: any) {
const today = todayLocal();
const [mode, setMode] = useState<'7' | '30' | 'custom'>('7');
const [start, setStart] = useState(addDays(today, -6)); const [end, setEnd] = useState(today);
const range = mode === '7'? { s: addDays(today, -6), e: today}: mode === '30'? { s: addDays(today, -29), e: today}: { s: start, e: end};
const days = dateList(range.s, range.e);
const revOf = (d: string) => data.dayRecords.find((r: DayRecord) => r.date === d)?.revenue || 0;
const totalRevenue = days.reduce((s: number, d: string) => s + revOf(d), 0);
const totalGuests = days.reduce((s: number, d: string) => s + (data.dayRecords.find((r: DayRecord) => r.date === d)?.guests || 0), 0);
const totalOrders = days.reduce((s: number, d: string) => s + (data.dayRecords.find((r: DayRecord) => r.date === d)?.orders || 0), 0);
const maxRev = Math.max(1, ...days.map(revOf));
const issueCount: Record<string, number> = {};
data.checkRuns.filter((r: CheckRun) => r.date >= range.s && r.date <= range.e).forEach((r: CheckRun) => r.items.filter((i: CheckItem) => i.status === 'issue').forEach((i: CheckItem) => { issueCount[i.label] = (issueCount[i.label] || 0) + 1;}));
const topIssues = Object.entries(issueCount).sort((a, b) => b[1] - a[1]).slice(0, 5);
const maxIssue = Math.max(1, ...topIssues.map(([, n]) => n));
// 每日完成率（正常項 / 全部項）；無紀錄日為 null（折線斷點）
const rates = days.map((d: string) => {
const items = data.checkRuns.filter((r: CheckRun) => r.date === d).flatMap((r: CheckRun) => r.items);
if (!items.length) return null;
return Math.round((items.filter((i: CheckItem) => i.status === 'ok').length / items.length) * 100);
});
// SVG 折線圖尺寸（天數多時加寬、手機可橫向捲動）
const LW = Math.max(360, days.length * 56), LH = 220, LP = { l: 38, r: 16, t: 24, b: 36 };
const lx = (i: number) => LP.l + (days.length <= 1 ? (LW - LP.l - LP.r) / 2 : (i / (days.length - 1)) * (LW - LP.l - LP.r));
const ly = (v: number) => LP.t + (1 - v / 100) * (LH - LP.t - LP.b);
const segments: string[] = [];
let seg: string[] = [];
rates.forEach((v, i) => {
if (v === null) { if (seg.length) segments.push(seg.join(' ')); seg = []; }
else seg.push(`${lx(i)},${ly(v)}`);
});
if (seg.length) segments.push(seg.join(' '));
// SVG 長條圖尺寸
const BW = Math.max(360, days.length * 64), BH = 260, BP = { l: 12, r: 12, t: 30, b: 44 };
const slot = (BW - BP.l - BP.r) / Math.max(1, days.length);
const barW = Math.min(44, slot * 0.62);
const by = (v: number) => BP.t + (1 - v / maxRev) * (BH - BP.t - BP.b);
return (
<div className="card"><h2>區間分析</h2>
<div style={{ display: 'flex', gap: 6, marginBottom: 12, flexWrap: 'wrap'}}>
<button className={`ghost ${mode === '7'? 'active': ''}`} onClick={() => setMode('7')}>7 天</button>
<button className={`ghost ${mode === '30'? 'active': ''}`} onClick={() => setMode('30')}>30 天</button>
<button className={`ghost ${mode === 'custom'? 'active': ''}`} onClick={() => setMode('custom')}>自訂區間</button>
</div>
{mode === 'custom' && <div style={{ display: 'flex', gap: 8, marginBottom: 12}}><input type="date" value={start} onChange={(e) => setStart(e.target.value)} /><input type="date" value={end} onChange={(e) => setEnd(e.target.value)} /></div>}
<p>{range.s} ～ {range.e}</p>
<p>總營業額 NT$ {totalRevenue.toLocaleString()} · 來客 {totalGuests} 人 · 訂單 {totalOrders} 筆 · 客單價（營業額 ÷ 來客數）{fmtAvg(totalRevenue, totalGuests)} · 每單金額 {totalOrders ? `NT$ ${Math.round(totalRevenue / totalOrders).toLocaleString()}` : '—'}</p>
<h3>完成率趨勢</h3>
<div className="chart-scroll">
<svg width={LW} height={LH} viewBox={`0 0 ${LW} ${LH}`} role="img" aria-label="每日完成率折線圖" style={{ display: 'block' }}>
{[0, 50, 100].map((v) => (<g key={v}>
<line x1={LP.l} x2={LW - LP.r} y1={ly(v)} y2={ly(v)} stroke="#e5ddd0" strokeWidth="1" />
<text x={LP.l - 6} y={ly(v) + 4} textAnchor="end" fontSize="11" fill="#888">{v}%</text>
</g>))}
{segments.map((pts, i) => pts.includes(' ')
? <polyline key={i} points={pts} fill="none" stroke="#b45309" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
: null)}
{rates.map((v, i) => v === null
? (<g key={days[i]}>
<circle cx={lx(i)} cy={ly(0)} r="5" fill="#fff" stroke="#bbb" strokeWidth="1.5" strokeDasharray="2 2" />
<text x={lx(i)} y={ly(0) - 10} textAnchor="middle" fontSize="10" fill="#aaa">無</text>
<text x={lx(i)} y={LH - 12} textAnchor="middle" fontSize="11" fill="#aaa">{days[i].slice(5)}</text>
</g>)
: (<g key={days[i]}>
<circle cx={lx(i)} cy={ly(v)} r="4" fill="#b45309" />
<text x={lx(i)} y={ly(v) - 10} textAnchor="middle" fontSize="11" fontWeight="700" fill="#92400e">{v}%</text>
<text x={lx(i)} y={LH - 12} textAnchor="middle" fontSize="11" fill="#666">{days[i].slice(5)}</text>
</g>))}
</svg>
</div>
<p className="muted">無紀錄日以虛線圓圈標示，折線在該日中斷。</p>
<h3>營業額長條圖</h3>
<div className="chart-scroll">
<svg width={BW} height={BH} viewBox={`0 0 ${BW} ${BH}`} role="img" aria-label="每日營業額長條圖" style={{ display: 'block' }}>
<line x1={BP.l} x2={BW - BP.r} y1={BH - BP.b} y2={BH - BP.b} stroke="#d6d0c4" strokeWidth="1" />
{days.map((d: string, i: number) => {
const rev = revOf(d);
const cx = BP.l + slot * i + slot / 2;
return (<g key={d}>
<rect x={cx - barW / 2} y={by(rev)} width={barW} height={Math.max(rev > 0 ? 2 : 0, BH - BP.b - by(rev))} rx="4" fill={rev > 0 ? '#b45309' : '#e5ddd0'} />
<text x={cx} y={by(rev) - 6} textAnchor="middle" fontSize="11" fontWeight="700" fill="#92400e">{rev.toLocaleString()}</text>
<text x={cx} y={BH - BP.b + 18} textAnchor="middle" fontSize="11" fill="#666">{d.slice(5)}</text>
</g>);
})}
</svg>
</div>
<h3>最常出問題項目</h3>
{topIssues.length === 0? <p className="muted">此區間沒有標示「有問題」的項目。</p>: topIssues.map(([label, n]) => (
<div key={label} className="hbar-row">
<span className="hbar-label">{label}</span>
<div className="hbar-track"><div className="hbar-fill" style={{ width: `${Math.max(4, (n / maxIssue) * 100)}%` }} /></div>
<span className="hbar-count">{n} 次</span>
</div>))}
</div>
);
}

// 範本單列：老闆可直接編輯文字（textarea 自動高度、完整顯示不截斷），改了出現「儲存」，存好顯示綠色已儲存；只保留刪除。
function TemplateRow({ t, type, canEdit, index, onDelete, onSave }: any) {
const [draft, setDraft] = useState(t.label);
const [saved, setSaved] = useState(false);
const [saving, setSaving] = useState(false);
const taRef = useRef<HTMLTextAreaElement | null>(null);
useEffect(() => { setDraft(t.label); }, [t.label]);
useEffect(() => { const el = taRef.current; if (el) { el.style.height = 'auto'; el.style.height = `${el.scrollHeight}px`; } }, [draft]);
const dirty = draft.trim() !== '' && draft.trim() !== t.label;
return (
<div style={{ display: 'flex', gap: 6, alignItems: 'center', padding: '6px 0', borderTop: '1px solid #eee', opacity: t.enabled ? 1 : 0.5, flexWrap: 'nowrap' }}>
<span className="muted" style={{ minWidth: 28, flexShrink: 0 }}>{index + 1}.</span>
{canEdit
? <textarea ref={taRef} value={draft} rows={1} onChange={(e) => { setDraft(e.target.value); setSaved(false); }} style={{ flex: 1, minWidth: 0, resize: 'none', overflow: 'hidden', lineHeight: 1.4 }} aria-label="範本項目文字" />
: <span style={{ flex: 1, minWidth: 0 }}>{t.label}</span>}
{!t.enabled && <span className="muted" style={{ flexShrink: 0 }}>（已停用）</span>}
{canEdit && dirty && <button className="ghost small" style={{ flexShrink: 0, whiteSpace: 'nowrap' }} disabled={saving} onClick={async () => { setSaving(true); const ok = await onSave(type, t.id, draft.trim()); setSaving(false); if (ok) setSaved(true); }}>{saving ? '儲存中…' : '儲存'}</button>}
{saved && !dirty && <span style={{ color: '#16a34a', fontWeight: 700, flexShrink: 0 }}>已儲存</span>}
{canEdit && <button className="ghost small" style={{ flexShrink: 0, whiteSpace: 'nowrap' }} onClick={() => onDelete(type, t)}>刪除</button>}
</div>
);
}


// 共用排序拖曳清單（成員管理、開店範本、打烊範本共用）。
// 修復 iPhone 拖不動：
//  - 舊實作拖曳中即時重排 DOM，iOS Safari 會對被搬動的 pointer capture 元素發 pointercancel，拖曳直接中斷；
//    新實作拖曳中完全不動 DOM 順序，只用 transform 讓被拖列跟隨手指、其他列動畫讓位，放開才真正換序。
//  - 整列可拖（不只 44px 把手），列與把手都設 touch-action:none，避免 iOS 把垂直拖曳當頁面捲動攔截。
//  - 關閉文字選取與 iOS 長按 callout；把手加大到 56px 並加底色，明確可抓。
function DragHandle() {
return <span aria-label="拖曳排序" style={{ flexShrink: 0, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: 56, height: 56, margin: '-6px -4px -6px 0', fontSize: 28, lineHeight: 1, color: '#555', background: '#f6f4ef', borderRadius: 10, touchAction: 'none', userSelect: 'none', WebkitUserSelect: 'none', WebkitTouchCallout: 'none' } as any}>≡</span>;
}
function SortableList({ items, onReorder, rowStyle, renderRow }: any) {
const [drag, setDrag] = useState<{ id: string; dy: number; target: number } | null>(null);
const dragRef = useRef<{ id: string; pointerId: number; startY: number; startIndex: number; heights: number[]; centers: number[]; dy: number; target: number } | null>(null);
const listRef = useRef<HTMLDivElement | null>(null);
const itemsRef = useRef<any[]>(items);
itemsRef.current = items;
function targetFor(d: any, dy: number) {
const center = d.centers[d.startIndex] + dy;
let target = 0;
d.centers.forEach((c: number, i: number) => { if (i !== d.startIndex && center > c) target++; });
return target;
}
function onDown(e: any, item: any, index: number) {
if (dragRef.current) return;
const box = listRef.current; if (!box) return;
const rows = Array.from(box.querySelectorAll('[data-sort-row]')) as HTMLElement[];
if (rows.length !== itemsRef.current.length) return;
const rects = rows.map((r) => r.getBoundingClientRect());
e.preventDefault();
dragRef.current = { id: item.id, pointerId: e.pointerId, startY: e.clientY, startIndex: index, heights: rects.map((r) => r.height), centers: rects.map((r) => r.top + r.height / 2), dy: 0, target: index };
setDrag({ id: item.id, dy: 0, target: index });
try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); } catch {}
}
function onMove(e: any) {
const d = dragRef.current; if (!d || e.pointerId !== d.pointerId) return;
e.preventDefault();
const dy = e.clientY - d.startY;
const target = targetFor(d, dy);
d.dy = dy; d.target = target;
setDrag({ id: d.id, dy, target });
}
function onUp(e: any) {
const d = dragRef.current; if (!d || e.pointerId !== d.pointerId) return;
dragRef.current = null; setDrag(null);
if (d.target !== d.startIndex) {
const next = [...itemsRef.current];
const [moved] = next.splice(d.startIndex, 1);
next.splice(d.target, 0, moved);
onReorder(next);
}
}
return (
<div ref={listRef}>
{items.map((item: any, i: number) => {
const isDrag = !!drag && drag.id === item.id;
let shift = 0;
if (drag && !isDrag) {
const d = dragRef.current;
const h = d ? d.heights[items.findIndex((x: any) => x.id === drag.id)] : 0;
const start = items.findIndex((x: any) => x.id === drag.id);
if (start >= 0 && start < drag.target && i > start && i <= drag.target) shift = -h;
else if (start >= 0 && drag.target < start && i >= drag.target && i < start) shift = h;
}
return (
<div key={item.id} data-sort-row={item.id} data-dragging={isDrag ? 'true' : undefined}
onPointerDown={(e) => onDown(e, item, i)} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}
onContextMenu={(e) => e.preventDefault()}
style={{ display: 'flex', gap: 8, alignItems: 'center', padding: '8px 0', borderTop: '1px solid #eee', flexWrap: 'nowrap', minHeight: 64, position: 'relative', background: '#fff', touchAction: 'none', userSelect: 'none', WebkitUserSelect: 'none', WebkitTouchCallout: 'none', cursor: isDrag ? 'grabbing' : 'grab', transform: isDrag ? `translateY(${drag!.dy}px) scale(1.02)` : shift ? `translateY(${shift}px)` : undefined, transition: isDrag ? 'none' : 'transform 160ms ease', zIndex: isDrag ? 10 : undefined, boxShadow: isDrag ? '0 10px 24px rgba(0,0,0,.22)' : undefined, borderRadius: isDrag ? 10 : undefined, ...(rowStyle ? rowStyle(item) : {}) } as any}>
{renderRow(item, i)}
</div>
);
})}
</div>
);
}

// 範本清單（開店／打烊各一份，排序模式互不干擾）：排序拖曳用共用 SortableList（整列可拖）。
function TemplateList({ type, title, items, canEdit, reload, setMsg }: any) {
const [newLabel, setNewLabel] = useState('');
const [sortMode, setSortMode] = useState(false);
const [sortList, setSortList] = useState<TemplateItem[]>([]);
const [sortBusy, setSortBusy] = useState(false);
const [sortSaved, setSortSaved] = useState(false);
const sortListRef = useRef<TemplateItem[]>([]);
const sorted = [...items].sort((a: TemplateItem, b: TemplateItem) => a.order - b.order);
function applySortList(list: TemplateItem[]) { sortListRef.current = list; setSortList(list); }
async function toggleSortMode() {
if (!sortMode) { applySortList(sorted); setSortSaved(false); setSortMode(true); return; }
setSortBusy(true);
try {
await api('/api/templates', { type, orderIds: sortListRef.current.map((t) => t.id) }, 'PATCH');
setSortMode(false); setSortSaved(true); await reload();
} catch (e: any) { setMsg(e.message); }
finally { setSortBusy(false); }
}
async function saveLabel(tp: string, id: string, label: string): Promise<boolean> {
try { await api('/api/templates', { type: tp, id, label }, 'PATCH'); await reload(); return true; }
catch (e: any) { setMsg(e.message); return false; }
}
async function deleteItem(tp: string, item: TemplateItem) {
try { await api('/api/templates', { type: tp, id: item.id }, 'DELETE'); await reload(); }
catch (e: any) { setMsg(e.message); }
}
async function addItem() {
if (!newLabel.trim()) return;
try { await api('/api/templates', { type, label: newLabel.trim() }); setNewLabel(''); await reload(); }
catch (e: any) { setMsg(e.message); }
}
return (
<div className="card">
<div className="card-head">
<h2>{title}</h2>
{canEdit && <button className="ghost small" disabled={sortBusy} onClick={toggleSortMode} style={{ flexShrink: 0, whiteSpace: 'nowrap' }}>{sortBusy ? '儲存中…' : sortMode ? '完成' : '排序'}</button>}
</div>
{sortMode && <p className="muted" style={{ margin: '8px 0 0' }}>按住整列（或右邊三條橫線）上下拖曳調整順序，排好按「完成」儲存。</p>}
{sortSaved && !sortMode && <p style={{ color: '#16a34a', margin: '8px 0 0' }}>已儲存</p>}
{sortMode
? <SortableList items={sortList} onReorder={applySortList} rowStyle={(t: TemplateItem) => ({ opacity: t.enabled ? 1 : 0.5 })} renderRow={(t: TemplateItem, i: number) => (<>
<span className="muted" style={{ minWidth: 28, flexShrink: 0 }}>{i + 1}.</span>
<span style={{ flex: 1, minWidth: 0 }}>{t.label}{!t.enabled && <span className="muted">（已停用）</span>}</span>
<DragHandle />
</>)} />
: <div>
{sorted.map((t, i) => (
<TemplateRow key={t.id} t={t} type={type} canEdit={canEdit} index={i} onDelete={deleteItem} onSave={saveLabel} />
))}
{canEdit && <div style={{ display: 'flex', gap: 6, marginTop: 8 }}><input value={newLabel} onChange={(e) => setNewLabel(e.target.value)} placeholder="新增項目…" style={{ flex: 1, minWidth: 0 }} /><button className="ghost" style={{ flexShrink: 0, whiteSpace: 'nowrap' }} onClick={addItem}>新增</button></div>}
{!canEdit && <p className="muted" style={{ marginTop: 8 }}>範本僅供查看，編輯需要對應的範本權限。</p>}
</div>}
</div>
);
}


// 角色權限設定（具「角色權限設定」子權限者可操作，老闆全部通過）：所有角色都可改名、調整權限、刪除（使用中不可刪）；老闆權限固定不在此設定。
function PermissionChecks({ value, onChange, locked = [] }: { value: PageKey[]; onChange: (v: PageKey[]) => void; locked?: PageKey[] }) {
return (
<div style={{ margin: '8px 0' }}>
{PERMISSION_GROUPS.map(([group, defs]) => (
<div key={group} style={{ display: 'flex', flexWrap: 'wrap', gap: '6px 14px', alignItems: 'center', marginBottom: 4 }}>
<span className="muted" style={{ fontSize: 13, minWidth: 34 }}>{group}</span>
{defs.map(([k, label]) => (
<label key={k} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 15, minHeight: 36 }}>
<input type="checkbox" checked={locked.includes(k) || value.includes(k)} disabled={locked.includes(k)} onChange={(e) => onChange(e.target.checked ? [...value, k] : value.filter((x) => x !== k))} style={{ width: 20, height: 20 }} />
{label}
</label>
))}
</div>
))}
</div>
);
}
function RoleRow({ role, reload, setMsg }: any) {
const [name, setName] = useState(role.name);
const [perms, setPerms] = useState<PageKey[]>(role.permissions || []);
const [busy, setBusy] = useState(false);
const [saved, setSaved] = useState(false);
useEffect(() => { setName(role.name); setPerms(role.permissions || []); }, [role.id, role.name, JSON.stringify(role.permissions)]);
const dirty = name.trim() !== role.name || JSON.stringify([...perms].sort()) !== JSON.stringify([...(role.permissions || [])].sort());
return (
<div style={{ borderTop: '1px solid #eee', padding: '12px 0' }}>
<div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'nowrap' }}>
<input value={name} onChange={(e) => { setName(e.target.value); setSaved(false); }} aria-label="角色名稱" style={{ flex: 1, minWidth: 0 }} />
</div>
<PermissionChecks value={perms} onChange={(v) => { setPerms(v); setSaved(false); }} />
<div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
<button className="ghost small" disabled={busy || !dirty} onClick={async () => { setBusy(true); try { await api('/api/roles', { id: role.id, name: name.trim(), permissions: perms }, 'PATCH'); setSaved(true); await reload(); } catch (e: any) { setMsg(e.message); } finally { setBusy(false); } }}>{busy ? '儲存中…' : '儲存'}</button>
<button className="ghost small" disabled={busy} onClick={async () => { if (!window.confirm(`確定要刪除「${role.name}」角色嗎？`)) return; setBusy(true); try { await api('/api/roles', { id: role.id }, 'DELETE'); await reload(); } catch (e: any) { setMsg(e.message); } finally { setBusy(false); } }}>刪除角色</button>
{saved && !dirty && <span style={{ color: '#16a34a', fontWeight: 700 }}>已儲存</span>}
</div>
</div>
);
}
// 老闆列：名稱固定「老闆」不可改、無刪除；成員管理與角色權限設定必帶鎖定，其餘勾選控制老闆自己畫面顯示。
function OwnerRow({ ownerPages, reload, setMsg }: any) {
const [perms, setPerms] = useState<PageKey[]>(ownerPages || []);
const [busy, setBusy] = useState(false);
const [saved, setSaved] = useState(false);
useEffect(() => { setPerms(ownerPages || []); }, [JSON.stringify(ownerPages)]);
const dirty = JSON.stringify([...perms].sort()) !== JSON.stringify([...(ownerPages || [])].sort());
return (
<div style={{ borderTop: '1px solid #eee', padding: '12px 0' }}>
<div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'nowrap' }}>
<input value="老闆" disabled aria-label="角色名稱" style={{ flex: 1, minWidth: 0 }} />
</div>
<PermissionChecks value={perms} locked={['members', 'roles']} onChange={(v) => { setPerms(v); setSaved(false); }} />
<div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
<button className="ghost small" disabled={busy || !dirty} onClick={async () => { setBusy(true); try { await api('/api/settings', { ownerPages: perms }); setSaved(true); await reload(); } catch (e: any) { setMsg(e.message); } finally { setBusy(false); } }}>{busy ? '儲存中…' : '儲存'}</button>
{saved && !dirty && <span style={{ color: '#16a34a', fontWeight: 700 }}>已儲存</span>}
</div>
</div>
);
}
function RolePermissionsCard({ roles, reload, setMsg, isOwner, ownerPages }: any) {
const [newName, setNewName] = useState('');
const [newPerms, setNewPerms] = useState<PageKey[]>(['today', 'open', 'close', 'incident']);
const [busy, setBusy] = useState(false);
const [err, setErr] = useState('');
return (
<div className="card">
<div className="card-head"><h2>角色權限設定</h2></div>
<p className="muted" style={{ margin: '8px 0 0' }}>勾選每個角色開放的頁面與設定子功能；沒開放的不會出現在該角色的導覽與設定頁，後端也會擋資料。老闆的成員管理與角色權限設定必帶，其餘勾選只控制老闆自己畫面顯示。</p>
{isOwner && <OwnerRow ownerPages={ownerPages} reload={reload} setMsg={setMsg} />}
{roles.length === 0 && <p className="muted" style={{ marginTop: 12 }}>目前沒有任何角色，請在下方新增角色後，再指派給成員。</p>}
{roles.map((r: RoleDef) => <RoleRow key={r.id} role={r} reload={reload} setMsg={setMsg} />)}
<div style={{ borderTop: '1px dashed #e5ddd0', paddingTop: 14, marginTop: 4 }}>
<h3 style={{ margin: '0 0 8px' }}>新增自訂角色</h3>
<input value={newName} onChange={(e) => { setNewName(e.target.value); setErr(''); }} placeholder="角色名稱，例如：副店長、工讀生" />
<PermissionChecks value={newPerms} onChange={setNewPerms} />
<button className="primary" disabled={busy} onClick={async () => { if (!newName.trim()) { setErr('請填寫角色名稱'); return; } setBusy(true); setErr(''); try { await api('/api/roles', { name: newName.trim(), permissions: newPerms }); setNewName(''); await reload(); } catch (e: any) { setErr(e.message); } finally { setBusy(false); } }}>{busy ? '新增中…' : '新增角色'}</button>
{err && <p style={{ color: '#dc2626', marginTop: 8 }}>{err}</p>}
</div>
</div>
);
}

function SettingsView({ me, data, reload, setMsg}: any) {
const isOwner = me.role === 'owner';
const myPerms: PageKey[] = me.permissions || [];
const ownerPages: PageKey[] = data.settings.ownerPages || ['today', 'record', 'analysis', 'members', 'roles', 'templateOpen', 'templateClose'];
const canMembers = isOwner ? ownerPages.includes('members') : myPerms.includes('members');
const canRoles = isOwner ? ownerPages.includes('roles') : myPerms.includes('roles');
const canTemplateOpen = isOwner ? ownerPages.includes('templateOpen') : myPerms.includes('templateOpen');
const canTemplateClose = isOwner ? ownerPages.includes('templateClose') : myPerms.includes('templateClose');
const roles: RoleDef[] = data.roles || [];
const [googleId, setGoogleId] = useState(data.settings.googleClientId || ''); const [lineId, setLineId] = useState(data.settings.lineChannelId || ''); const [saved, setSaved] = useState(false);
const [memberSaved, setMemberSaved] = useState(false);
// 成員排序模式：共用 SortableList 整列拖曳；按「完成」才存後端。
const [sortMode, setSortMode] = useState(false);
const [sortList, setSortList] = useState<Account[]>([]);
const [sortBusy, setSortBusy] = useState(false);
const sortListRef = useRef<Account[]>([]);
function applySortList(list: Account[]) { sortListRef.current = list; setSortList(list); }
async function toggleSortMode() {
if (!sortMode) { applySortList([...data.members]); setMemberSaved(false); setSortMode(true); return; }
setSortBusy(true);
try {
await api('/api/members', { order: sortListRef.current.map((m) => m.id) }, 'PATCH');
setSortMode(false); setMemberSaved(true); await reload();
} catch (e: any) { setMsg(e.message); }
finally { setSortBusy(false); }
}
const [newPairRole, setNewPairRole] = useState<string>(roles[0]?.id || '');
useEffect(() => { if (!roles.some((r) => r.id === newPairRole)) setNewPairRole(roles[0]?.id || ''); }, [roles.map((r) => r.id).join(',')]); const [newPairName, setNewPairName] = useState(''); const [newPairing, setNewPairing] = useState<any>(null); const [pairErr, setPairErr] = useState('');
const [lineOwnerId, setLineOwnerId] = useState(data.settings.lineOwnerUserId || '');
const [lineSaved, setLineSaved] = useState(false);
return (
<div>
{canMembers && <div className="card">
<div className="card-head">
<h2>成員管理</h2>
<button className="ghost small" disabled={sortBusy} onClick={toggleSortMode} style={{ flexShrink: 0, whiteSpace: 'nowrap' }}>{sortBusy ? '儲存中…' : sortMode ? '完成' : '排序'}</button>
</div>
{sortMode && <p className="muted" style={{ margin: '8px 0 0' }}>按住整列（或右邊三條橫線）上下拖曳調整順序，排好按「完成」儲存。</p>}
{sortMode
? <SortableList items={sortList} onReorder={applySortList} renderRow={(m: Account) => (<>
<span style={{ flex: 1, minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{m.name} · {roleLabel(m.role, roles, m.roleName)} {!m.active ? '· 已停用' : ''}</span>
<DragHandle />
</>)} />
: data.members.map((m: Account) => (
<div key={m.id} data-member-row style={{ display: 'flex', gap: 8, alignItems: 'center', padding: '8px 0', borderTop: '1px solid #eee', flexWrap: 'nowrap', minHeight: 56, position: 'relative', background: '#fff' }}>
<span style={{ flex: 1, minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{m.name} · {roleLabel(m.role, roles, m.roleName)} {!m.active? '· 已停用': ''}</span>
{m.id!== me.id && (isOwner || m.role !== 'owner') && <>
<select value={(m.role === 'owner' || roles.some((r) => r.id === m.role)) ? m.role : ''} onChange={async (e) => { if (!e.target.value) return; setMemberSaved(false); try { await api('/api/members', { id: m.id, role: e.target.value}, 'PATCH'); setMemberSaved(true); await reload();} catch (err: any) { setMsg(err.message);}}} style={{ width: 96, flexShrink: 0, padding: '8px 6px'}}>
<option value="" disabled>請選職位</option>{roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}{isOwner && <option value="owner">老闆</option>}
</select>
<button className="ghost small" style={{ flexShrink: 0, whiteSpace: 'nowrap' }} onClick={async () => { if (!window.confirm(`確定要刪除 ${m.name} 嗎？刪除後該帳號將無法再登入。`)) return; setMemberSaved(false); try { await api('/api/members', { id: m.id }, 'DELETE'); setMemberSaved(true); await reload();} catch (err: any) { setMsg(err.message);}}}>刪除</button>
</>}
</div>
))}
{memberSaved && !sortMode && <p style={{ color: '#16a34a', marginTop: 8 }}>已儲存</p>}
<div style={{ borderTop: '1px solid #eee', marginTop: 16, paddingTop: 16 }}>
<h3 style={{ margin: '0 0 8px' }}>新增成員</h3>
<p className="muted" style={{ marginTop: 0 }}>產生一組 6 位數字配對碼，抄給對方；對方註冊登入後在等待畫面輸入配對碼，就自動取得你設定的角色。配對碼只能用一次。</p>
<div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center'}}>
<select value={newPairRole} disabled={roles.length === 0} onChange={(e) => setNewPairRole(e.target.value)} style={{ width: 130}}>{roles.length === 0 ? <option value="">尚無角色</option> : roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select>
<input value={newPairName} onChange={(e) => { setNewPairName(e.target.value); setPairErr(''); }} placeholder="成員名稱" style={{ flex: 1, minWidth: 140 }} />
<button className="primary" disabled={roles.length === 0} onClick={async () => { if (!newPairRole) { setPairErr('尚無角色，請先在角色權限設定新增角色'); return; } if (!newPairName.trim()) { setPairErr('請填寫成員名稱'); return; } setPairErr(''); try { const j = await api('/api/pairings', { role: newPairRole, name: newPairName.trim() }); setNewPairing(j.pairing); setNewPairName(''); await reload();} catch (e: any) { setMsg(e.message);}}}>新增配對碼</button>
</div>
{pairErr && <p style={{ color: '#dc2626', marginTop: 8 }}>{pairErr}</p>}
{newPairing && <div style={{ marginTop: 12, padding: 12, border: '1px solid #16a34a', borderRadius: 8}}><p style={{ margin: 0 }}>配對碼（{roleLabel(newPairing.role, roles)}{newPairing.name? ` · ${newPairing.name}`: ''}）：</p><p style={{ fontSize: 32, letterSpacing: 8, margin: '4px 0', fontWeight: 700 }}>{newPairing.code}</p><p className="muted" style={{ margin: 0 }}>請把這組號碼告訴對方，只能用一次。</p></div>}
{data.pairings && data.pairings.length > 0 && <>
<h3 style={{ marginTop: 16 }}>配對碼清單</h3>
{[...data.pairings].reverse().map((p: Pairing) => {
const usedBy = p.usedByAccountId? data.members.find((m: Account) => m.id === p.usedByAccountId): null;
return <div key={p.code} style={{ borderTop: '1px solid #eee', padding: '8px 0', display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center'}}><span style={{ fontSize: 18, letterSpacing: 3, fontWeight: 700 }}>{p.code}</span><span>{roleLabel(p.role, roles)}{p.name? ` · ${p.name}`: ''}</span><span className="muted">{p.createdAt}</span><span style={{ color: p.usedByAccountId? '#666': '#16a34a'}}>{p.usedByAccountId? `已使用${usedBy? `（${usedBy.name}）`: ''}`: '未使用'}</span></div>;
})}
</>}
</div>
</div>}
{canRoles && <RolePermissionsCard roles={roles} reload={reload} setMsg={setMsg} isOwner={isOwner} ownerPages={ownerPages} />}
{canTemplateOpen && <TemplateList type="open" title="開店檢查表範本" items={data.templates.open} canEdit={true} reload={reload} setMsg={setMsg} />}
{canTemplateClose && <TemplateList type="close" title="打烊檢查表範本" items={data.templates.close} canEdit={true} reload={reload} setMsg={setMsg} />}
{isOwner && <div className="card"><h2>LINE 通知老闆</h2>
<p className="muted">開店／打烊檢查完成、以及高嚴重程度異狀回報時，會用 LINE 通知老闆。需另建 LINE Messaging API 頻道（與 LINE 登入頻道不同），並把該頻道的權杖設在 Vercel 環境變數，權杖不存放在網站裡。</p>
<label>老闆 LINE 使用者 ID</label>
<input value={lineOwnerId} onChange={(e) => { setLineOwnerId(e.target.value); setLineSaved(false); }} placeholder="例如 Uxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx" style={{ marginBottom: 8 }} />
<button className="primary" onClick={async () => { try { await api('/api/settings', { lineOwnerUserId: lineOwnerId.trim() }); setLineSaved(true); await reload(); } catch (e: any) { setLineSaved(false); setMsg(e.message); } }}>儲存 LINE 通知設定</button>
{lineSaved && <p style={{ color: '#16a34a', marginTop: 8 }}>已儲存</p>}
<p style={{ marginTop: 12 }}>通知權杖狀態：{data.settings.lineNotifyConfigured
? <span style={{ color: '#16a34a', fontWeight: 700 }}>已設定</span>
: <span style={{ color: '#dc2626', fontWeight: 700 }}>尚未設定</span>}</p>
{!data.settings.lineNotifyConfigured && <p className="muted">尚未設定權杖：請在 Vercel 專案環境變數設定 LINE_MESSAGING_ACCESS_TOKEN（LINE Messaging API 頻道的 Channel access token），設定後重新部署才會生效。在此之前通知會被略過，不會真的送出。</p>}
<h3 style={{ marginTop: 16 }}>最近通知紀錄</h3>
{(!data.notifications || data.notifications.length === 0)
? <p className="muted">尚無通知紀錄。</p>
: data.notifications.map((n: NotificationEvent) => (
<div key={n.id} style={{ borderTop: '1px solid #eee', padding: '8px 0' }}>
<span className="muted">{new Date(n.createdAt).toLocaleString('zh-TW', { timeZone: 'Asia/Taipei', hour12: false })}</span>{' '}
<span style={{ color: n.status === 'sent' ? '#16a34a' : n.status === 'failed' ? '#dc2626' : '#888', fontWeight: 700 }}>{NOTIFY_STATUS_LABEL[n.status]}</span>
<p style={{ margin: '4px 0' }}>{n.message}</p>
</div>))}
</div>}
{isOwner && <div className="card"><h2>資料匯出</h2>
<p className="muted">下載 CSV 檔，Excel 可直接開啟。</p>
<div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
<a className="ghost download-link" href="/api/export?type=dayrecords">營運紀錄 CSV</a>
<a className="ghost download-link" href="/api/export?type=checkruns">檢查結果 CSV</a>
</div>
</div>}
{isOwner && <div className="card"><h2>第三方登入設定（僅老闆）</h2>
<label>Google Client ID</label><input value={googleId} onChange={(e) => { setGoogleId(e.target.value); setSaved(false); }} placeholder="未設定時可用環境變數 GOOGLE_CLIENT_ID" style={{ marginBottom: 8}} />
<label>LINE Channel ID</label><input value={lineId} onChange={(e) => { setLineId(e.target.value); setSaved(false); }} placeholder="未設定時可用環境變數 LINE_CHANNEL_ID" style={{ marginBottom: 8}} />
<p className="muted">Client Secret 請用環境變數 GOOGLE_OAUTH_CLIENT_SECRET / LINE_CHANNEL_SECRET 設定，不存放在此。</p>
<button className="primary" onClick={async () => { try { await api('/api/settings', { googleClientId: googleId, lineChannelId: lineId}); setSaved(true); await reload();} catch (e: any) { setSaved(false); setMsg(e.message);}}}>儲存設定</button>
{saved && <p style={{ color: '#16a34a', marginTop: 8 }}>第三方登入設定已儲存</p>}
</div>}
</div>
);
}
