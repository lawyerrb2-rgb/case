// เรียก Telegram Bot API
export interface SendResult {
  ok: boolean;
  status: number;
  description?: string;
}

export async function sendMessage(token: string, chatId: number, text: string): Promise<SendResult> {
  const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id: chatId, text, parse_mode: "HTML", disable_web_page_preview: true }),
  });
  if (res.ok) return { ok: true, status: res.status };
  let description: string | undefined;
  try {
    description = (await res.json()).description;
  } catch { /* ไม่มีเนื้อหา */ }
  return { ok: false, status: res.status, description };
}

/** ส่งหลายข้อความตามลำดับ หยุดทันทีถ้าข้อความใดล้มเหลว */
export async function sendAll(token: string, chatId: number, texts: string[]): Promise<SendResult> {
  let last: SendResult = { ok: true, status: 200 };
  for (const t of texts) {
    last = await sendMessage(token, chatId, t);
    if (!last.ok) return last;
  }
  return last;
}
