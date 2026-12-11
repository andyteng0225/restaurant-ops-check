import { uid, type StoreData, type NotificationEvent } from './store';

// LINE Messaging API 推播給老闆。權杖只從環境變數讀取，絕不寫入 store 或程式碼
// （store 的 data.json 為公開存取）。呼叫端負責在 notifyOwner 之後 saveData(data)，
// 事件紀錄才會一併持久化。本函式不 throw：未設定回 skipped、推播失敗回 failed。
export async function notifyOwner(
  data: StoreData,
  type: NotificationEvent['type'],
  message: string,
): Promise<NotificationEvent> {
  const event: NotificationEvent = {
    id: uid(),
    type,
    message: String(message),
    status: 'skipped',
    createdAt: new Date().toISOString(),
  };

  const token = process.env.LINE_MESSAGING_ACCESS_TOKEN;
  const to = (data.settings?.lineOwnerUserId || '').trim() || process.env.LINE_OWNER_USER_ID || '';

  if (token && to) {
    try {
      const res = await fetch('https://api.line.me/v2/bot/message/push', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ to, messages: [{ type: 'text', text: event.message }] }),
      });
      event.status = res.ok ? 'sent' : 'failed';
    } catch {
      event.status = 'failed';
    }
  }

  if (!Array.isArray(data.notifications)) data.notifications = [];
  data.notifications.push(event);
  if (data.notifications.length > 200) {
    data.notifications = data.notifications.slice(-200);
  }
  return event;
}
