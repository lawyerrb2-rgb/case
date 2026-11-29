// แปลงข้อความที่ผู้ใช้พิมพ์ในบอตให้เป็น "ความต้องการ" (intent) และช่วงวันที่ — ฟังก์ชันล้วน
import { addDays, monthStart } from "./dates.ts";

export type Intent =
  | "help" | "link" | "unlink" | "setgroup"
  | "today" | "tomorrow" | "week" | "nextweek" | "month" | "nextmonth" | "next" | "mine" | "case";

const COMMANDS: Record<string, Intent> = {
  start: "help", help: "help", link: "link", unlink: "unlink", setgroup: "setgroup",
  today: "today", tomorrow: "tomorrow", week: "week", nextweek: "nextweek",
  month: "month", nextmonth: "nextmonth", next: "next", mine: "mine", case: "case",
};

export interface ParsedMessage {
  intent: Intent | null;
  args: string;
}

/** รองรับทั้ง /คำสั่ง (รวมรูปแบบ /today@ชื่อบอต ในกลุ่ม) และข้อความภาษาไทยทั่วไป */
export function parseMessage(text: string): ParsedMessage {
  const t = text.trim();
  if (t.startsWith("/")) {
    const [head, ...rest] = t.split(/\s+/);
    const name = head.slice(1).split("@")[0].toLowerCase();
    return { intent: COMMANDS[name] ?? null, args: rest.join(" ").trim() };
  }

  const has = (...words: string[]) => words.some((w) => t.includes(w));
  let intent: Intent | null = null;
  if (has("สัปดาห์หน้า", "อาทิตย์หน้า", "สัปดาห์ถัดไป", "อาทิตย์ถัดไป")) intent = "nextweek";
  else if (has("สัปดาห์นี้", "อาทิตย์นี้", "7 วัน", "7วัน")) intent = "week";
  else if (has("เดือนหน้า", "เดือนถัดไป")) intent = "nextmonth";
  else if (has("เดือนนี้")) intent = "month";
  else if (has("พรุ่งนี้")) intent = "tomorrow";
  else if (has("วันนี้")) intent = "today";
  else if (has("นัดถัดไป", "นัดต่อไป", "นัดล่าสุด")) intent = "next";
  else if (has("ของฉัน", "ของผม", "ของดิฉัน")) intent = "mine";
  return { intent, args: "" };
}

export interface DateRange {
  title: string;
  fromStr: string; // รวมวันนี้
  toStr: string; // ไม่รวมวันนี้ (exclusive)
}

/** ช่วงวันที่ของแต่ละคำถาม (ปฏิทินไทย) — "week" = วันนี้ถึงอีก 7 วัน ตรงกับรอบแจ้งเตือนล่วงหน้า 7 วัน */
export function rangeFor(intent: Intent, todayStr: string): DateRange | null {
  switch (intent) {
    case "today":
      return { title: "นัดหมายวันนี้", fromStr: todayStr, toStr: addDays(todayStr, 1) };
    case "tomorrow":
      return { title: "นัดหมายพรุ่งนี้", fromStr: addDays(todayStr, 1), toStr: addDays(todayStr, 2) };
    case "week":
      return { title: "นัดหมายใน 7 วันข้างหน้า (รวมวันนี้)", fromStr: todayStr, toStr: addDays(todayStr, 8) };
    case "nextweek":
      return { title: "นัดหมายสัปดาห์หน้า (อีก 8-14 วันข้างหน้า)", fromStr: addDays(todayStr, 8), toStr: addDays(todayStr, 15) };
    case "month":
      return { title: "นัดหมายที่เหลือของเดือนนี้", fromStr: todayStr, toStr: monthStart(todayStr, 1) };
    case "nextmonth":
      return { title: "นัดหมายเดือนหน้า", fromStr: monthStart(todayStr, 1), toStr: monthStart(todayStr, 2) };
    case "mine":
      return { title: "นัดหมายของฉัน (30 วันข้างหน้า)", fromStr: todayStr, toStr: addDays(todayStr, 31) };
    default:
      return null;
  }
}

export const HELP_TEXT = [
  "🤖 <b>บอตแจ้งเตือนนัดหมายคดี</b>",
  "",
  "<b>เชื่อมบัญชี (ทำครั้งเดียว)</b>",
  "สร้างรหัสที่หน้าเว็บ → ข้อมูลส่วนตัว → เชื่อม Telegram แล้วส่ง",
  "/link รหัส (ในแชตส่วนตัวกับบอต)",
  "",
  "<b>ถามนัดหมาย</b> (พิมพ์คำสั่ง หรือพิมพ์ภาษาไทยธรรมดาก็ได้)",
  "/today — นัดวันนี้",
  "/tomorrow — นัดพรุ่งนี้",
  "/week — นัดใน 7 วันข้างหน้า",
  "/nextweek — นัดสัปดาห์หน้า (อีก 8-14 วัน)",
  "/month — นัดที่เหลือของเดือนนี้",
  "/nextmonth — นัดเดือนหน้า",
  "/next — นัดถัดไป 5 นัด",
  "/mine — นัดในคดีที่ฉันรับผิดชอบ (30 วัน)",
  "/case เลขคดีดำ — นัดของคดีนั้น เช่น /case ผบ.552/2569",
  "ตัวอย่างพิมพ์: \"สัปดาห์หน้ามีนัดอะไรบ้าง\" \"พรุ่งนี้มีนัดไหม\"",
  "",
  "<b>อื่นๆ</b>",
  "/unlink — ยกเลิกการเชื่อมบัญชี",
  "/setgroup — (ผู้ดูแลระบบ/เลขา/หุ้นส่วน ส่งในกลุ่ม) ตั้งกลุ่มนี้เป็นกลุ่มรับแจ้งเตือนของสำนักงาน",
  "",
  "🔔 ระบบแจ้งเตือนอัตโนมัติ 08:00 น. ล่วงหน้า 15 วัน, 7 วัน และในวันนัด",
].join("\n");
