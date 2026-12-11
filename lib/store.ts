import fs from 'fs';
import path from 'path';

// 資料結構：單一 JSON，保存 accounts / sessions / 範本 / 紀錄。
export type Role = 'owner' | 'manager' | 'staff' | 'pending';
export interface Account { id: string; email: string; name: string; passwordHash: string; salt: string; role: Role; active: boolean; provider?: 'email' | 'google' | 'line'; lineUserId?: string; createdAt: string; }
// 配對碼：老闆新增成員時產生，6 位數字、一次使用；pending 帳號輸入後自動取得對應角色。
export interface Pairing { code: string; role: 'manager' | 'staff'; name: string; createdBy: string; usedByAccountId: string | null; createdAt: string; usedAt: string | null; }
export interface Session { token: string; accountId: string; expiresAt: string; }
export interface TemplateItem { id: string; label: string; enabled: boolean; order: number; }
export interface CheckItem { templateId: string; label: string; status: 'ok' | 'issue' | 'na'; note: string; }
export interface CheckRun { id: string; type: 'open' | 'close'; date: string; accountId: string; items: CheckItem[]; submittedAt: string; }
export interface Incident { id: string; date: string; area: string; severity: 'low' | 'medium' | 'high'; description: string; status: 'open' | 'resolved'; accountId: string; createdAt: string; resolvedAt?: string | null; }
export interface DayRecord { id: string; date: string; revenue: number; guests: number; orders: number; note: string; accountId: string; updatedAt: string; }
export interface StoreData {
  accounts: Account[]; sessions: Session[];
  templates: { open: TemplateItem[]; close: TemplateItem[] };
  checkRuns: CheckRun[]; incidents: Incident[]; dayRecords: DayRecord[];
  settings: { googleClientId: string; lineChannelId: string };
  pairings: Pairing[];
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
    settings: { googleClientId: '', lineChannelId: '' },
    pairings: [],
  };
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
    return { ...defaultData(), ...data };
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
  if (g.__roc_data) return g.__roc_data as StoreData;
  let data: StoreData | null = null;
  // 優先讀 Blob（Vercel 上以 OIDC + 已連接商店認證；本機無憑證時失敗即退回 /tmp）。
  data = await loadFromBlob();
  if (!data) {
    try { if (fs.existsSync(TMP_FILE)) data = { ...defaultData(), ...JSON.parse(fs.readFileSync(TMP_FILE, 'utf8')) }; } catch {}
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
