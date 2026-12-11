import fs from 'fs';
import path from 'path';

// 資料結構：單一 JSON，保存 accounts / sessions / 範本 / 紀錄。
// role：'owner'（老闆）／'pending'（等待指派）／角色定義 id（內建 'manager' 店長、'staff' 員工，或自訂角色 id）。
export type Role = string;
export type PageKey = 'today' | 'open' | 'close' | 'incident' | 'record' | 'analysis' | 'settings';
export const PAGE_KEYS: PageKey[] = ['today', 'open', 'close', 'incident', 'record', 'analysis', 'settings'];
export interface RoleDef { id: string; name: string; permissions: PageKey[]; builtin?: boolean; }
export function defaultRoles(): RoleDef[] {
  return [
    { id: 'manager', name: '店長', permissions: ['today', 'open', 'close', 'incident', 'record', 'settings'], builtin: true },
    { id: 'staff', name: '員工', permissions: ['today', 'open', 'close', 'incident'], builtin: true },
  ];
}
export function sanitizePermissions(v: unknown): PageKey[] {
  if (!Array.isArray(v)) return [];
  return PAGE_KEYS.filter((k) => v.includes(k));
}
// 帳號的開放頁面：老闆全部；pending 無；其餘依角色定義，定義遺失時退回內建預設（相容舊資料）。
export function permissionsFor(data: StoreData, acc: { role: string }): PageKey[] {
  if (acc.role === 'owner') return [...PAGE_KEYS];
  if (acc.role === 'pending') return [];
  const def = (data.roles || []).find((r) => r.id === acc.role);
  if (def) return sanitizePermissions(def.permissions);
  const fallback = defaultRoles().find((r) => r.id === acc.role);
  return fallback ? [...fallback.permissions] : [];
}
export function hasPermission(data: StoreData, acc: { role: string }, page: PageKey): boolean {
  return permissionsFor(data, acc).includes(page);
}
export function roleNameFor(data: StoreData, role: string): string {
  if (role === 'owner') return '老闆';
  if (role === 'pending') return '等待指派權限';
  const def = (data.roles || []).find((r) => r.id === role);
  if (def) return def.name;
  const fallback = defaultRoles().find((r) => r.id === role);
  return fallback ? fallback.name : role;
}
export interface Account { id: string; email: string; name: string; passwordHash: string; salt: string; role: Role; active: boolean; provider?: 'email' | 'google' | 'line'; lineUserId?: string; createdAt: string; sortOrder?: number; }
// 配對碼：老闆新增成員時產生，6 位數字、一次使用；pending 帳號輸入後自動取得對應角色。
export interface Pairing { code: string; role: string; name: string; createdBy: string; usedByAccountId: string | null; createdAt: string; usedAt: string | null; }
export interface Session { token: string; accountId: string; expiresAt: string; }
export interface TemplateItem { id: string; label: string; enabled: boolean; order: number; }
export interface CheckItem { templateId: string; label: string; status: 'ok' | 'issue' | 'na'; note: string; photoUrl?: string; }
export interface CheckRun { id: string; type: 'open' | 'close'; date: string; accountId: string; items: CheckItem[]; submittedAt: string; }
export interface Incident { id: string; date: string; area: string; severity: 'low' | 'medium' | 'high'; description: string; status: 'open' | 'in_progress' | 'resolved'; accountId: string; createdAt: string; resolvedAt?: string | null; assigneeId?: string | null; photoUrl?: string; }
export interface DayRecord { id: string; date: string; revenue: number; guests: number; orders: number; note: string; accountId: string; updatedAt: string; }
// LINE 通知事件紀錄（僅訊息內容與狀態，絕不存放任何權杖；store 為公開存取）。
export interface NotificationEvent { id: string; type: 'checkrun' | 'incident'; message: string; status: 'sent' | 'skipped' | 'failed'; createdAt: string; }
export interface StoreData {
  accounts: Account[]; sessions: Session[];
  templates: { open: TemplateItem[]; close: TemplateItem[] };
  checkRuns: CheckRun[]; incidents: Incident[]; dayRecords: DayRecord[];
  settings: { googleClientId: string; lineChannelId: string; lineOwnerUserId: string };
  pairings: Pairing[];
  notifications: NotificationEvent[];
  roles: RoleDef[];
}

const OPEN_DEFAULT = ['店內外環境清潔完成，地面無垃圾雜物','招牌、燈光、空調、音響設備正常運作','收銀機、POS 系統與發票機正常','今日菜單、特餐與售完品項已確認','食材備料充足，效期與冷藏溫度正常','餐具、杯具、紙巾等耗材補充完成','員工出勤確認，制服儀容整齊','洗手間清潔完成，備品充足','開店前安全檢查：瓦斯、電源、消防設備正常','今日營業目標與注意事項已向團隊說明'];
const CLOSE_DEFAULT = ['當日營業額已結算，現金與帳務相符','收銀機、POS 已關帳，發票存根整理完成','廚房爐火、瓦斯、電源已關閉','冰箱、冷凍庫溫度正常，食材妥善保存','店內外環境清潔完成，垃圾已處理','餐具已清洗消毒並歸位','洗手間清潔完成，門窗已上鎖','明日備料與訂貨已確認','交班事項已記錄並通知相關人員'];

export function defaultData(): StoreData {
  return {
    accounts: [], sessions: [],
    templates: {
      open: OPEN_DEFAULT.map((label, i) => ({ id: `open-${i + 1}`, label, enabled: true, order: i + 1 })),
      close: CLOSE_DEFAULT.map((label, i) => ({ id: `close-${i + 1}`, label, enabled: true, order: i + 1 })),
    },
    checkRuns: [], incidents: [], dayRecords: [],
    settings: { googleClientId: '', lineChannelId: '', lineOwnerUserId: '' },
    pairings: [],
    notifications: [],
    roles: defaultRoles(),
  };
}

// 相容舊資料：缺欄位補預設值；settings 須與預設合併（淺層展開會整包覆蓋）。
export function normalizeData(raw: any): StoreData {
  const base = defaultData();
  // 原地補欄位（保留物件參照，避免快取中的 data 被換掉造成寫入遺失）。
  const data: StoreData = (raw && typeof raw === 'object') ? raw : base;
  for (const k of Object.keys(base) as (keyof StoreData)[]) {
    if ((data as any)[k] === undefined) (data as any)[k] = (base as any)[k];
  }
  if (!data.settings || typeof data.settings !== 'object') data.settings = { ...base.settings };
  for (const k of Object.keys(base.settings) as (keyof StoreData['settings'])[]) {
    if (data.settings[k] === undefined) data.settings[k] = base.settings[k];
  }
  if (!Array.isArray(data.notifications)) data.notifications = [];
  if (!Array.isArray(data.pairings)) data.pairings = [];
  if (!Array.isArray(data.accounts)) data.accounts = [];
  if (!Array.isArray(data.sessions)) data.sessions = [];
  if (!Array.isArray(data.checkRuns)) data.checkRuns = [];
  if (!Array.isArray(data.incidents)) data.incidents = [];
  if (!Array.isArray(data.dayRecords)) data.dayRecords = [];
  if (!data.templates || !Array.isArray(data.templates.open) || !Array.isArray(data.templates.close)) data.templates = base.templates;
  // 舊資料沒有角色定義時補內建店長／員工；有定義但缺內建角色也補上（不覆蓋老闆已調整的權限）。
  if (!Array.isArray(data.roles)) data.roles = defaultRoles();
  for (const def of defaultRoles()) {
    if (!data.roles.some((r: any) => r && r.id === def.id)) data.roles.push(def);
  }
  data.roles = data.roles.filter((r: any) => r && typeof r.id === 'string' && typeof r.name === 'string')
    .map((r: any) => ({ id: r.id, name: r.name, permissions: sanitizePermissions(r.permissions), builtin: !!r.builtin || r.id === 'manager' || r.id === 'staff' }));
  return data;
}

const TMP_FILE = '/tmp/restaurant-ops-check-data.json';
const g = globalThis as any;

export function uid(): string { return Math.random().toString(36).slice(2, 10) + Date.now().toString(36); }
export function todayStr(d = new Date()): string {
  // 以 Asia/Taipei 計日
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
}

async function loadFromBlob(): Promise<StoreData | null> {
  try {
    const { list } = await import('@vercel/blob');
    const res = await list({ prefix: 'data.json', limit: 1 });
    const blob = res.blobs.find((b: any) => b.pathname === 'data.json');
    if (!blob) return null;
    const r = await fetch(blob.url, { cache: 'no-store' });
    if (!r.ok) return null;
    const data = await r.json();
    return normalizeData(data);
  } catch { return null; }
}

async function saveToBlob(data: StoreData): Promise<boolean> {
  try {
    const { put } = await import('@vercel/blob');
    // @vercel/blob v2：已連接商店時以 Vercel OIDC（VERCEL_OIDC_TOKEN + BLOB_STORE_ID）自動取權杖，
    // 不需 BLOB_READ_WRITE_TOKEN；若有設定該變數也會沿用。v2 預設禁止覆寫既有檔案，須明確允許。
    await put('data.json', JSON.stringify(data), { access: 'public', addRandomSuffix: false, allowOverwrite: true, contentType: 'application/json' });
    return true;
  } catch { return false; }
}

export async function loadData(): Promise<StoreData> {
  if (g.__roc_data) { g.__roc_data = normalizeData(g.__roc_data); return g.__roc_data as StoreData; }
  let data: StoreData | null = null;
  // 優先讀 Blob（Vercel 上以 OIDC + 已連接商店認證；本機無憑證時失敗即退回 /tmp）。
  data = await loadFromBlob();
  if (!data) {
    try { if (fs.existsSync(TMP_FILE)) data = normalizeData(JSON.parse(fs.readFileSync(TMP_FILE, 'utf8'))); } catch {}
  }
  if (!data) data = defaultData();
  g.__roc_data = data;
  return data;
}

export async function saveData(data: StoreData): Promise<void> {
  g.__roc_data = data;
  if (await saveToBlob(data)) return;
  try { fs.mkdirSync(path.dirname(TMP_FILE), { recursive: true }); fs.writeFileSync(TMP_FILE, JSON.stringify(data)); } catch {}
}

export function getOAuthConfig(data: StoreData) {
  return {
    googleClientId: process.env.GOOGLE_CLIENT_ID || data.settings.googleClientId || '',
    lineChannelId: process.env.LINE_CHANNEL_ID || data.settings.lineChannelId || '',
  };
}
