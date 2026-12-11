# 開店通 OpenCheck

台灣版 MeazureUp 概念的餐廳每日營運查核工具：今日總覽、開店／打烊檢查表、異狀回報、營運紀錄、區間分析、成員與範本設定，以及 Email 登入系統（另可接 Google / LINE 登入）。

## 本機開發

```bash
npm install
npm run dev      # http://localhost:3000
npm run build    # 建置檢查
npm start        # 以正式模式啟動
```

需要 Node.js 20 以上。

## 功能

- **今日總覽**：開店／打烊完成率、今日營業額與來客數、未處理異狀提醒。
- **開店檢查表**（10 項通用項目）、**打烊檢查表**（9 項通用項目）：每項可標正常／有問題／不適用，加備註，提交後存為當日紀錄。
- **異狀回報**：區域、嚴重程度（低／中／高）、描述，可標已處理、可重開。
- **營運紀錄**：每日營業額、來客數、訂單數、交班備註，可新增／更新。
- **區間分析**：7 天、30 天、自訂區間；完成率趨勢、營業額長條圖、客單價、最常出問題項目。
- **設定**：成員清單與老闆／店長／員工角色管理、檢查表範本編輯（新增、排序、啟用／停用、刪除）。
- **登入系統**：Email 註冊／登入，密碼以 Node `crypto` scrypt 雜湊，session cookie 有效 30 天。第一個註冊的帳號自動成為老闆，之後註冊的帳號先為「等待指派權限」，須由老闆在設定頁指派為店長或員工後才能使用功能。僅老闆可指派權限與停用帳號，伺服器端 API 會強制檢查。

首次打開沒有任何預設營運假紀錄，只有通用檢查表範本；註冊第一位帳號即為老闆。

## 資料儲存（輕量方案）

本專案**沒有接 Supabase、沒有外部資料庫、沒有 Prisma**。資料以一個 JSON 結構（`lib/store.ts`）保存 accounts、sessions、檢查表範本、check runs、異狀、營運紀錄：

- 資料以 Vercel Blob（`@vercel/blob` v2）存一個 `data.json`：只要在 Vercel 把 Blob 商店連到專案，部署時即以 OIDC（`VERCEL_OIDC_TOKEN` + `BLOB_STORE_ID`）自動認證，不需手動複製權杖；重啟／重新部署後資料不遺失。
- 若未連接 Blob（例如本機開發），退回 Node 全域記憶體，開發時另寫一份到 `/tmp/restaurant-ops-check-data.json`，方便本機重啟後仍可讀回（正式環境請務必連接 Blob）。

## Vercel 部署所需環境變數

| 變數 | 必填 | 說明 |
| --- | --- | --- |
| `BLOB_READ_WRITE_TOKEN` | 選填 | 在 Vercel 以外環境使用的 Blob 讀寫權杖；Vercel 上已連接商店時改走 OIDC，不需設定。 |
| `GOOGLE_CLIENT_ID` | 選填 | Google OAuth Client ID。未設定時登入頁 Google 按鈕顯示「尚未設定」。 |
| `GOOGLE_OAUTH_CLIENT_SECRET` | 選填 | Google OAuth Client Secret，換 token 時使用。 |
| `LINE_CHANNEL_ID` | 選填 | LINE Login Channel ID。未設定時登入頁 LINE 按鈕顯示「尚未設定」。 |
| `LINE_CHANNEL_SECRET` | 選填 | LINE Login Channel Secret，換 token 時使用。 |

部署方式：把本專案推到 Git 並在 Vercel 匯入，或用 `vercel` CLI 部署；在 Vercel 專案設定中加入上述環境變數後重新部署即可。

Google / LINE 的 Client ID 也可以在登入後由老闆在「設定」頁輸入，存到儲存層；環境變數優先於設定頁的值。OAuth 回呼網址就是網站實際網址本身（`window.location.origin + window.location.pathname`，Google 與 LINE 共用同一個，沒有 `/auth/callback` 路徑）。
