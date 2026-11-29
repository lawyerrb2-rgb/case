// วางแผนการแจ้งเตือนอัตโนมัติ (ฟังก์ชันล้วน): นัดไหน → ส่งให้แชตไหน → ยังไม่เคยส่งหรือไม่
import { bkkDateString, dayDiff } from "./dates.ts";
import type { ScheduleEvent } from "./format.ts";

/** แจ้งเตือนล่วงหน้า 15 วัน, 7 วัน และในวันนัด (0 วัน) */
export const REMINDER_DAYS = [0, 7, 15];

export function sentKey(eventId: string, days: number, eventDateIso: string, chatId: number): string {
  return `${eventId}|${days}|${new Date(eventDateIso).toISOString()}|${chatId}`;
}

export interface ChatPlan {
  chatId: number;
  isGroup: boolean;
  items: { ev: ScheduleEvent; days: number }[];
}

export function planReminders(p: {
  events: ScheduleEvent[];
  todayStr: string;
  lawyerChats: Map<string, number>; // user_id -> chat_id (แชตส่วนตัวของทนายผู้รับผิดชอบ)
  groupChats: Map<string, number>; // organization_id -> chat_id ของกลุ่มสำนักงาน
  alreadySent: Set<string>;
}): { byChat: Map<number, ChatPlan>; noRecipient: number } {
  const byChat = new Map<number, ChatPlan>();
  let noRecipient = 0;

  for (const ev of p.events) {
    const days = dayDiff(p.todayStr, bkkDateString(new Date(ev.event_date)));
    if (!REMINDER_DAYS.includes(days)) continue;

    const targets: { chatId: number; isGroup: boolean }[] = [];
    const lawyerChat = ev.assigned_lawyer_id ? p.lawyerChats.get(ev.assigned_lawyer_id) : undefined;
    const groupChat = p.groupChats.get(ev.organization_id);
    if (lawyerChat !== undefined) targets.push({ chatId: lawyerChat, isGroup: false });
    if (groupChat !== undefined && groupChat !== lawyerChat) targets.push({ chatId: groupChat, isGroup: true });

    if (targets.length === 0) {
      noRecipient++;
      continue;
    }
    for (const t of targets) {
      if (p.alreadySent.has(sentKey(ev.event_id, days, ev.event_date, t.chatId))) continue;
      const plan = byChat.get(t.chatId) ?? { chatId: t.chatId, isGroup: t.isGroup, items: [] };
      plan.items.push({ ev, days });
      byChat.set(t.chatId, plan);
    }
  }
  return { byChat, noRecipient };
}
