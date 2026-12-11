'use client';
import { useEffect, useState, useCallback} from 'react';

type Role = 'owner' | 'manager' | 'staff' | 'pending';
interface Account { id: string; email: string; name: string; role: Role; active: boolean; provider?: string;}
interface TemplateItem { id: string; label: string; enabled: boolean; order: number;}
interface CheckItem { templateId: string; label: string; status: 'ok' | 'issue' | 'na'; note: string;}
interface CheckRun { id: string; type: 'open' | 'close'; date: string; accountId: string; items: CheckItem[]; submittedAt: string;}
interface Incident { id: string; date: string; area: string; severity: 'low' | 'medium' | 'high'; description: string; status: 'open' | 'resolved'; createdAt: string;}
interface DayRecord { id: string; date: string; revenue: number; guests: number; orders: number; note: string;}
interface Pairing { code: string; role: 'manager' | 'staff'; name: string; createdBy: string; usedByAccountId: string | null; createdAt: string; usedAt: string | null;}
interface StateData { account: Account; templates: { open: TemplateItem[]; close: TemplateItem[]}; checkRuns: CheckRun[]; incidents: Incident[]; dayRecords: DayRecord[]; members: Account[]; settings: { googleClientId: string; lineChannelId: string}; pairings: Pairing[];}

const ROLE_LABEL: Record<Role, string> = { owner: '老闆', manager: '店長', staff: '員工', pending: '等待指派權限'};
const SEV_LABEL = { low: '低', medium: '中', high: '高'};
function todayLocal() { return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit'}).format(new Date());}
function addDays(dateStr: string, n: number) { const d = new Date(dateStr + 'T00:00:00+08:00'); d.setDate(d.getDate() + n); return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit'}).format(d);}
function dateList(start: string, end: string) { const out: string[] = []; let d = start; while (d <= end) { out.push(d); d = addDays(d, 1); if (out.length > 370) break;} return out;}
async function api(path: string, body?: any, method = 'POST') {
const r = await fetch(path, { method, headers: { 'Content-Type': 'application/json'}, body: body? JSON.stringify(body): undefined});
const j = await r.json().catch(() => ({}));
if (!r.ok) throw new Error(j.error || '操作失敗');
return j;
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
setOk(`配對成功，已取得「${ROLE_LABEL[j.account.role as Role]}」權限，正在進入…`);
await reload();
} catch (e: any) { setErr(e.message); }
}
return (
<main style={{ maxWidth: 720, margin: '0 auto', padding: 24}}>
<h1>開店通 OpenCheck</h1>
<div className="card"><p>嗨，{me.name}（{me.email}）</p><p>你的帳號為「等待指派權限」，請等待老闆在設定頁指派為店長或員工後再使用。</p>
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
const openIncidents = data?.incidents.filter((i: Incident) => i.status === 'open') || [];
function rate(run?: CheckRun) { if (!run ||!run.items.length) return null; const done = run.items.filter((i) => i.status!== 'na').length; const ok = run.items.filter((i) => i.status === 'ok').length; return { done, total: run.items.length, pct: Math.round((ok / Math.max(1, run.items.filter((i) => i.status!== 'na').length)) * 100)};}
const or = rate(openRun), cr = rate(closeRun);
const isOwner = me.role === 'owner';
// 依角色顯示分頁：[key, 桌機標籤, 手機短標籤]
const ROLE_TABS: Record<string, [string, string, string][]> = {
staff: [['today', '今日總覽', '總覽'], ['open', '開店檢查', '開店'], ['close', '打烊檢查', '打烊'], ['incident', '異狀回報', '異狀']],
manager: [['today', '今日總覽', '總覽'], ['open', '開店檢查', '開店'], ['close', '打烊檢查', '打烊'], ['incident', '異狀回報', '異狀'], ['record', '營運紀錄', '紀錄'], ['settings', '設定', '設定']],
owner: [['today', '今日總覽', '總覽'], ['record', '營運紀錄', '紀錄'], ['analysis', '區間分析', '分析'], ['settings', '設定', '設定']],
};
const tabs = ROLE_TABS[me.role as string] || ROLE_TABS.staff;
const activeTab = tabs.some(([k]) => k === tab) ? tab : 'today';
return (
<main className="app-main">
<header className="app-header">
<div className="brand"><span className="brand-mark"><svg width="34" height="34" viewBox="0 0 32 32" aria-hidden="true"><rect width="32" height="32" rx="9" fill="#b45309" /><path d="M9 16.5 13.5 21 23 11" stroke="#fff" strokeWidth="3" fill="none" strokeLinecap="round" strokeLinejoin="round" /></svg></span><span><span className="brand-name">開店通 OpenCheck</span><span className="brand-sub">餐廳每日營運查核</span></span></div>
<div className="user-area">
<span className="user-chip"><span className="user-name">{me.name}</span><span className="role-badge">{ROLE_LABEL[me.role as Role]}</span></span>
<button className="ghost small" onClick={async () => { await api('/api/auth/logout', {}); setMe(null);}}>登出</button>
</div>
</header>
<nav className="top-nav">{tabs.map(([k, label]) => <button key={k} className={activeTab === k? 'active': ''} onClick={() => { setTab(k); setMsg('');}}><NavIcon k={k} />{label}</button>)}</nav>
{msg && <p style={{ color: '#dc2626'}}>{msg}</p>}
{activeTab === 'today' && (
<div>
<div className={`stat-grid ${isOwner ? '' : 'cols-3'}`}>
<div className="card"><div className="muted">開店完成率</div><div className="stat">{or? `${or.pct}%`: '未提交'}</div><div className="muted">{or? `${or.done}/${or.total} 項已檢查`: '今日尚未提交開店檢查表'}</div></div>
<div className="card"><div className="muted">打烊完成率</div><div className="stat">{cr? `${cr.pct}%`: '未提交'}</div><div className="muted">{cr? `${cr.done}/${cr.total} 項已檢查`: '今日尚未提交打烊檢查表'}</div></div>
{isOwner && <div className="card"><div className="muted">今日營業額</div><div className="stat">NT$ {(todayRecord?.revenue || 0).toLocaleString()}</div><div className="muted">來客 {todayRecord?.guests || 0} 人 · 訂單 {todayRecord?.orders || 0} 筆</div></div>}
<div className="card"><div className="muted">未處理異狀</div><div className="stat">{openIncidents.length} 件</div><div className="muted">{openIncidents.filter((i: Incident) => i.severity === 'high').length} 件高嚴重程度</div></div>
</div>
{isOwner && openIncidents.length > 0 && <div className="card"><h3>未處理異狀提醒</h3>{openIncidents.slice(0, 5).map((i: Incident) => <p key={i.id}>{i.area} — {i.description}（{i.date}）</p>)}</div>}
{(!openRun ||!closeRun) && <div className="card"><p className="muted">今日尚有檢查表未提交：{!openRun? '開店 ': ''}{!closeRun? '打烊': ''}</p></div>}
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
useEffect(() => { if (!existing) setItems(templates.map((t) => ({ templateId: t.id, label: t.label, status: 'ok' as const, note: ''})));}, [type]);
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
</div>
))}
<button className="primary" onClick={submit} style={{ marginTop: 12}}>提交{type === 'open'? '開店': '打烊'}檢查表</button>
</div>
);
}

function IncidentView({ data, reload, setMsg}: any) {
const [area, setArea] = useState('內場'); const [severity, setSeverity] = useState('medium'); const [desc, setDesc] = useState('');
async function submit() {
try { await api('/api/incidents', { area, severity, description: desc, date: todayLocal()}); setDesc(''); setMsg('異狀已回報'); await reload();} catch (e: any) { setMsg(e.message);}
}
return (
<div>
<div className="card"><h2>回報異狀</h2>
<label>區域</label><select value={area} onChange={(e) => setArea(e.target.value)} style={{ marginBottom: 8}}>{['內場', '外場', '櫃檯', '洗手間', '倉庫', '其他'].map((a) => <option key={a}>{a}</option>)}</select>
<label>嚴重程度</label><select value={severity} onChange={(e) => setSeverity(e.target.value)} style={{ marginBottom: 8}}><option value="low">低</option><option value="medium">中</option><option value="high">高</option></select>
<label>描述</label><textarea value={desc} onChange={(e) => setDesc(e.target.value)} rows={3} placeholder="請描述異狀…" style={{ marginBottom: 8}} />
<button className="primary" onClick={submit}>送出回報</button>
</div>
<div className="card"><h3>異狀清單</h3>
{data.incidents.length === 0 && <p className="muted">目前沒有異狀紀錄。</p>}
{[...data.incidents].reverse().map((i: Incident) => (
<div key={i.id} style={{ borderTop: '1px solid #eee', padding: '10px 0'}}>
<span className={`badge sev-${i.severity}`}>{SEV_LABEL[i.severity]}</span> <b>{i.area}</b> · {i.date} · {i.status === 'open'? '未處理': '已處理'}
<p style={{ margin: '6px 0'}}>{i.description}</p>
<button className="ghost small" onClick={async () => { await api('/api/incidents', { id: i.id, status: i.status === 'open'? 'resolved': 'open'}, 'PATCH'); await reload();}}>{i.status === 'open'? '標示已處理': '重開'}</button>
</div>
))}
</div>
</div>
);
}

function RecordView({ data, reload, setMsg}: any) {
const today = todayLocal();
const [date, setDate] = useState(today); const [revenue, setRevenue] = useState(''); const [guests, setGuests] = useState(''); const [orders, setOrders] = useState(''); const [note, setNote] = useState('');
useEffect(() => { const r = data.dayRecords.find((x: DayRecord) => x.date === date); if (r) { setRevenue(String(r.revenue)); setGuests(String(r.guests)); setOrders(String(r.orders)); setNote(r.note);} else { setRevenue(''); setGuests(''); setOrders(''); setNote('');}}, [date]);
async function submit() {
try { await api('/api/dayrecords', { date, revenue: Number(revenue) || 0, guests: Number(guests) || 0, orders: Number(orders) || 0, note}); setMsg('營運紀錄已儲存'); await reload();} catch (e: any) { setMsg(e.message);}
}
return (
<div>
<div className="card"><h2>營運紀錄</h2>
<label>日期</label><input type="date" value={date} onChange={(e) => setDate(e.target.value)} style={{ marginBottom: 8}} />
<label>營業額（NT$）</label><input type="number" value={revenue} onChange={(e) => setRevenue(e.target.value)} style={{ marginBottom: 8}} />
<label>來客數</label><input type="number" value={guests} onChange={(e) => setGuests(e.target.value)} style={{ marginBottom: 8}} />
<label>訂單數</label><input type="number" value={orders} onChange={(e) => setOrders(e.target.value)} style={{ marginBottom: 8}} />
<label>交班備註</label><textarea value={note} onChange={(e) => setNote(e.target.value)} rows={3} style={{ marginBottom: 8}} />
<button className="primary" onClick={submit}>儲存紀錄</button>
</div>
<div className="card"><h3>近期紀錄</h3>
{data.dayRecords.length === 0 && <p className="muted">目前沒有營運紀錄。</p>}
{[...data.dayRecords].sort((a: DayRecord, b: DayRecord) => b.date.localeCompare(a.date)).slice(0, 14).map((r: DayRecord) => <p key={r.id}>{r.date} — NT$ {r.revenue.toLocaleString()} · {r.guests} 人 · {r.orders} 筆{r.note? ` · ${r.note}`: ''}</p>)}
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
const totalRevenue = days.reduce((s: number, d: string) => s + (data.dayRecords.find((r: DayRecord) => r.date === d)?.revenue || 0), 0);
const totalGuests = days.reduce((s: number, d: string) => s + (data.dayRecords.find((r: DayRecord) => r.date === d)?.guests || 0), 0);
const totalOrders = days.reduce((s: number, d: string) => s + (data.dayRecords.find((r: DayRecord) => r.date === d)?.orders || 0), 0);
const avgTicket = totalOrders? Math.round(totalRevenue / totalOrders): 0;
const maxRev = Math.max(1,...days.map((d: string) => data.dayRecords.find((r: DayRecord) => r.date === d)?.revenue || 0));
const issueCount: Record<string, number> = {};
data.checkRuns.filter((r: CheckRun) => r.date >= range.s && r.date <= range.e).forEach((r: CheckRun) => r.items.filter((i: CheckItem) => i.status === 'issue').forEach((i: CheckItem) => { issueCount[i.label] = (issueCount[i.label] || 0) + 1;}));
const topIssues = Object.entries(issueCount).sort((a, b) => b[1] - a[1]).slice(0, 5);
return (
<div className="card"><h2>區間分析</h2>
<div style={{ display: 'flex', gap: 6, marginBottom: 12, flexWrap: 'wrap'}}>
<button className={`ghost ${mode === '7'? 'active': ''}`} onClick={() => setMode('7')}>7 天</button>
<button className="ghost" onClick={() => setMode('30')}>30 天</button>
<button className="ghost" onClick={() => setMode('custom')}>自訂區間</button>
</div>
{mode === 'custom' && <div style={{ display: 'flex', gap: 8, marginBottom: 12}}><input type="date" value={start} onChange={(e) => setStart(e.target.value)} /><input type="date" value={end} onChange={(e) => setEnd(e.target.value)} /></div>}
<p>{range.s} ～ {range.e}</p>
<p>總營業額 NT$ {totalRevenue.toLocaleString()} · 來客 {totalGuests} 人 · 訂單 {totalOrders} 筆 · 客單價 NT$ {avgTicket.toLocaleString()}</p>
<h3>完成率趨勢</h3>
{days.map((d: string) => {
const runs = data.checkRuns.filter((r: CheckRun) => r.date === d);
const items = runs.flatMap((r: CheckRun) => r.items);
const ok = items.filter((i: CheckItem) => i.status === 'ok').length;
const pct = items.length? Math.round((ok / items.length) * 100): null;
return <p key={d}>{d}：{pct === null? '無紀錄': `${pct}%（${ok}/${items.length} 項正常）`}</p>;
})}
<h3>營業額長條圖</h3>
{days.map((d: string) => { const rev = data.dayRecords.find((r: DayRecord) => r.date === d)?.revenue || 0; return <div key={d} style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4}}><span style={{ width: 90, fontSize: 13}}>{d.slice(5)}</span><div className="bar" style={{ width: `${Math.max(2, (rev / maxRev) * 100)}%`}} /><span style={{ fontSize: 13}}>{rev.toLocaleString()}</span></div>;})}
<h3>最常出問題項目</h3>
{topIssues.length === 0? <p className="muted">此區間沒有標示「有問題」的項目。</p>: topIssues.map(([label, n]) => <p key={label}>{label} — {n} 次</p>)}
</div>
);
}

function SettingsView({ me, data, reload, setMsg}: any) {
const isOwner = me.role === 'owner';
const [newOpen, setNewOpen] = useState(''); const [newClose, setNewClose] = useState('');
const [googleId, setGoogleId] = useState(data.settings.googleClientId || ''); const [lineId, setLineId] = useState(data.settings.lineChannelId || ''); const [saved, setSaved] = useState(false);
const [memberSaved, setMemberSaved] = useState(false);
const [newPairRole, setNewPairRole] = useState<'manager' | 'staff'>('manager'); const [newPairName, setNewPairName] = useState(''); const [newPairing, setNewPairing] = useState<any>(null);
async function tplAction(type: string, action: string, item?: any, label?: string) {
try {
if (action === 'add') await api('/api/templates', { type, label});
else if (action === 'del') await api('/api/templates', { type, id: item.id}, 'DELETE');
else if (action === 'toggle') await api('/api/templates', { type, id: item.id, enabled:!item.enabled}, 'PATCH');
else if (action === 'up' || action === 'down') { const list = [...data.templates[type]].sort((a: any, b: any) => a.order - b.order); const idx = list.findIndex((x: any) => x.id === item.id); const swap = action === 'up'? idx - 1: idx + 1; if (swap < 0 || swap >= list.length) return; await api('/api/templates', { type, id: item.id, order: list[swap].order}, 'PATCH'); await api('/api/templates', { type, id: list[swap].id, order: item.order}, 'PATCH');}
await reload();
} catch (e: any) { setMsg(e.message);}
}
function tplList(type: string, newLabel: string, setNewLabel: any) {
return (<div>
{[...data.templates[type]].sort((a: any, b: any) => a.order - b.order).map((t: TemplateItem) => (
<div key={t.id} style={{ display: 'flex', gap: 6, alignItems: 'center', padding: '6px 0', borderTop: '1px solid #eee', opacity: t.enabled? 1: 0.5}}>
<span style={{ flex: 1}}>{t.order}. {t.label}{!t.enabled? '（已停用）': ''}</span>
{isOwner && <><button className="ghost small" onClick={() => tplAction(type, 'up', t)}>↑</button><button className="ghost small" onClick={() => tplAction(type, 'down', t)}>↓</button><button className="ghost small" onClick={() => tplAction(type, 'toggle', t)}>{t.enabled? '停用': '啟用'}</button><button className="ghost small" onClick={() => tplAction(type, 'del', t)}>刪除</button></>}
</div>
))}
{isOwner && <div style={{ display: 'flex', gap: 6, marginTop: 8}}><input value={newLabel} onChange={(e) => setNewLabel(e.target.value)} placeholder="新增項目…" /><button className="ghost" onClick={() => { if (newLabel.trim()) { tplAction(type, 'add', undefined, newLabel.trim()); setNewLabel('');}}}>新增</button></div>}
</div>);
}
return (
<div>
{isOwner && <div className="card"><h2>成員管理</h2>
{data.members.map((m: Account) => (
<div key={m.id} style={{ display: 'flex', gap: 8, alignItems: 'center', padding: '8px 0', borderTop: '1px solid #eee', flexWrap: 'wrap'}}>
<span style={{ flex: 1}}>{m.name}（{m.email}）· {ROLE_LABEL[m.role]} {!m.active? '· 已停用': ''}</span>
{isOwner && m.id!== me.id && <>
<select value={m.role} onChange={async (e) => { setMemberSaved(false); try { await api('/api/members', { id: m.id, role: e.target.value}, 'PATCH'); setMemberSaved(true); await reload();} catch (err: any) { setMsg(err.message);}}} style={{ width: 140}}>
<option value="pending">等待指派權限</option><option value="staff">員工</option><option value="manager">店長</option><option value="owner">老闆</option>
</select>
<button className="ghost small" onClick={async () => { setMemberSaved(false); try { await api('/api/members', { id: m.id, active:!m.active}, 'PATCH'); setMemberSaved(true); await reload();} catch (err: any) { setMsg(err.message);}}}>{m.active? '停用': '啟用'}</button>
<button className="ghost small" onClick={async () => { if (!window.confirm(`確定要刪除 ${m.name}（${m.email}）嗎？刪除後該帳號將無法再登入。`)) return; setMemberSaved(false); try { await api('/api/members', { id: m.id }, 'DELETE'); setMemberSaved(true); await reload();} catch (err: any) { setMsg(err.message);}}}>刪除</button>
</>}
</div>
))}
{memberSaved && <p style={{ color: '#16a34a', marginTop: 8 }}>已儲存</p>}
</div>}
{isOwner && <div className="card"><h2>新增成員（配對碼）</h2>
<p className="muted">產生一組 6 位數字配對碼，抄給對方；對方註冊登入後在等待畫面輸入配對碼，就自動取得你設定的角色。配對碼只能用一次。</p>
<div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center'}}>
<select value={newPairRole} onChange={(e) => setNewPairRole(e.target.value as 'manager' | 'staff')} style={{ width: 110}}><option value="manager">店長</option><option value="staff">員工</option></select>
<input value={newPairName} onChange={(e) => setNewPairName(e.target.value)} placeholder="成員名稱（選填）" style={{ flex: 1, minWidth: 140 }} />
<button className="primary" onClick={async () => { try { const j = await api('/api/pairings', { role: newPairRole, name: newPairName }); setNewPairing(j.pairing); setNewPairName(''); await reload();} catch (e: any) { setMsg(e.message);}}}>新增配對碼</button>
</div>
{newPairing && <div style={{ marginTop: 12, padding: 12, border: '1px solid #16a34a', borderRadius: 8}}><p style={{ margin: 0 }}>配對碼（{ROLE_LABEL[newPairing.role as Role]}{newPairing.name? ` · ${newPairing.name}`: ''}）：</p><p style={{ fontSize: 32, letterSpacing: 8, margin: '4px 0', fontWeight: 700 }}>{newPairing.code}</p><p className="muted" style={{ margin: 0 }}>請把這組號碼告訴對方，只能用一次。</p></div>}
<h3 style={{ marginTop: 16 }}>配對碼清單</h3>
{(!data.pairings || data.pairings.length === 0) && <p className="muted">目前沒有配對碼。</p>}
{[...(data.pairings || [])].reverse().map((p: Pairing) => {
const usedBy = p.usedByAccountId? data.members.find((m: Account) => m.id === p.usedByAccountId): null;
return <div key={p.code} style={{ borderTop: '1px solid #eee', padding: '8px 0', display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center'}}><span style={{ fontSize: 18, letterSpacing: 3, fontWeight: 700 }}>{p.code}</span><span>{ROLE_LABEL[p.role]}{p.name? ` · ${p.name}`: ''}</span><span className="muted">{p.createdAt}</span><span style={{ color: p.usedByAccountId? '#666': '#16a34a'}}>{p.usedByAccountId? `已使用${usedBy? `（${usedBy.name}）`: ''}`: '未使用'}</span></div>;
})}
</div>}
<div className="card"><h2>開店檢查表範本</h2>{tplList('open', newOpen, setNewOpen)}</div>
<div className="card"><h2>打烊檢查表範本</h2>{tplList('close', newClose, setNewClose)}</div>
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
