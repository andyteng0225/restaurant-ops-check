import './globals.css';
export const metadata = { title: '開店通 OpenCheck', description: '餐廳每日開店、打烊檢查與營運紀錄' };
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (<html lang="zh-Hant"><body>{children}</body></html>);
}
