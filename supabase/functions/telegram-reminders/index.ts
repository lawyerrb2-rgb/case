// Edge Function: ส่งแจ้งเตือนนัดหมายอัตโนมัติ (เรียกทุกเช้าจาก pg_cron — ดู sql/012b)
// ล่วงหน้า 15 วัน, 7 วัน และในวันนัด → แชตส่วนตัวของทนายผู้รับผิดชอบ + กลุ่มสำนักงาน (ถ้าตั้งไว้)
import { fetchOwnerNames, fetchSchedules, serviceClient } from "../_shared/db.ts";
import { addDays, bkkDateString, bkkDayStart } from "../_shared/dates.ts";
import { buildReminderMessages } from "../_shared/format.ts";
import { planReminders, sentKey } from "../_shared/reminders.ts";
import { sendAll } from "../_shared/telegram.ts";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "method not allowed" }, 405);

  const secret = Deno.env.get("CRON_SECRET");
  if (!secret || !safeEqual(req.headers.get("x-cron-secret") ?? "", secret)) {
    return json({ error: "unauthorized" }, 401);
  }
  const token = Deno.env.get("TELEGRAM_BOT_TOKEN");
  if (!token) return json({ error: "TELEGRAM_BOT_TOKEN is not set" }, 500);

  try {
    const sb = serviceClient();
    const todayStr = bkkDateString(new Date());

    // นัดตั้งแต่ต้นวันนี้ถึงสิ้นวันที่ +15 (ช่วงเดียวครอบคลุมทั้ง 3 รอบ)
    const events = await fetchSchedules(sb, {
      fromIso: bkkDayStart(todayStr).toISOString(),
      toIso: bkkDayStart(addDays(todayStr, 16)).toISOString(),
      limit: 5000,
    });
    if (events.length === 0) return json({ today: todayStr, candidates: 0, messagesSent: 0 });

    const orgIds = [...new Set(events.map((e) => e.organization_id))];
    const lawyerIds = [...new Set(events.map((e) => e.assigned_lawyer_id).filter((x): x is string => !!x))];

    const [{ data: orgs, error: orgErr }, { data: links, error: linkErr }, { data: logs, error: logErr }] = await Promise.all([
      sb.from("organizations").select("organization_id, telegram_group_chat_id").in("organization_id", orgIds),
      lawyerIds.length
        ? sb.from("telegram_links").select("user_id, telegram_user_id").in("user_id", lawyerIds)
        : Promise.resolve({ data: [], error: null }),
      sb.from("schedule_notifications").select("event_id, days_before, event_date, chat_id").in("event_id", events.map((e) => e.event_id)),
    ]);
    if (orgErr || linkErr || logErr) throw new Error((orgErr || linkErr || logErr)!.message);

    const groupChats = new Map<string, number>();
    for (const o of orgs ?? []) if (o.telegram_group_chat_id != null) groupChats.set(o.organization_id, Number(o.telegram_group_chat_id));
    const lawyerChats = new Map<string, number>();
    for (const l of links ?? []) lawyerChats.set(l.user_id, Number(l.telegram_user_id));
    const alreadySent = new Set((logs ?? []).map((l) => sentKey(l.event_id, l.days_before, l.event_date, Number(l.chat_id))));

    const { byChat, noRecipient } = planReminders({ events, todayStr, lawyerChats, groupChats, alreadySent });
    const ownerNames = await fetchOwnerNames(sb, lawyerIds);

    let messagesSent = 0;
    const failures: { chatId: number; status: number; description?: string }[] = [];

    for (const plan of byChat.values()) {
      const texts = buildReminderMessages(plan.items, todayStr, { showOwner: plan.isGroup, ownerNames });
      const result = await sendAll(token, plan.chatId, texts);
      if (!result.ok) {
        // ไม่บันทึกว่าส่งแล้ว → รอบถัดไปจะลองใหม่ (เช่น ผู้ใช้เผลอบล็อกบอตแล้วปลดบล็อก)
        failures.push({ chatId: plan.chatId, status: result.status, description: result.description });
        continue;
      }
      messagesSent += texts.length;
      const rows = plan.items.map(({ ev, days }) => ({
        event_id: ev.event_id,
        days_before: days,
        event_date: new Date(ev.event_date).toISOString(),
        chat_id: plan.chatId,
      }));
      const { error } = await sb.from("schedule_notifications").upsert(rows, { onConflict: "event_id,days_before,event_date,chat_id", ignoreDuplicates: true });
      if (error) console.error("บันทึกประวัติการแจ้งเตือนไม่สำเร็จ:", error.message);
    }

    return json({ today: todayStr, candidates: events.length, chats: byChat.size, messagesSent, noRecipient, failures });
  } catch (err) {
    console.error(err);
    return json({ error: err instanceof Error ? err.message : String(err) }, 500);
  }
});
