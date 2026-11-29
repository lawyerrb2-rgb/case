// จัดรูปแบบข้อความ Telegram (HTML) — ฟังก์ชันล้วน ไม่แตะเครือข่าย/ฐานข้อมูล จึงทดสอบได้ง่าย
// หลักการด้านความลับของลูกความ: ข้อความมีเฉพาะ เลขคดี ศาล เวลา ประเภทนัด (+ชื่อผู้รับผิดชอบ)
// "ไม่ใส่ชื่อคู่ความหรือรายละเอียดคดี" เพราะ Telegram ไม่ได้เข้ารหัสแบบ end-to-end
import { addDays, bkkDateString, dayDiff, TZ } from "./dates.ts";

export interface ScheduleEvent {
  event_id: string;
  event_date: string; // ISO
  event_type: string;
  organization_id: string;
  case_id: string;
  black_number: string;
  red_number: string | null;
  court_name: string;
  assigned_lawyer_id: string | null;
}

export function escapeHtml(v: unknown): string {
  return String(v ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

export function formatThaiDate(d: Date): string {
  return d.toLocaleDateString("th-TH", { timeZone: TZ, weekday: "short", day: "numeric", month: "short", year: "numeric" });
}

export function formatTime(d: Date): string {
  return d.toLocaleTimeString("th-TH", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hour12: false }) + " น.";
}

/** บล็อกข้อความของนัด 1 รายการ */
export function eventBlock(ev: ScheduleEvent, opts: { showOwner: boolean; ownerNames?: Map<string, string> }): string {
  const d = new Date(ev.event_date);
  const cases = [`ดำ ${escapeHtml(ev.black_number)}`];
  if (ev.red_number) cases.push(`แดง ${escapeHtml(ev.red_number)}`);
  const lines = [
    `• <b>${formatTime(d)}</b> ${escapeHtml(ev.event_type)}`,
    `   ⚖️ ${cases.join(" · ")}`,
    `   🏛 ${escapeHtml(ev.court_name)}`,
  ];
  if (opts.showOwner) {
    const owner = ev.assigned_lawyer_id ? opts.ownerNames?.get(ev.assigned_lawyer_id) : null;
    lines.push(`   👤 ${owner ? escapeHtml(owner) : "ยังไม่มอบหมาย"}`);
  }
  return lines.join("\n");
}

/** รวมบล็อกเป็นข้อความๆ ละไม่เกิน limit ตัวอักษร (Telegram จำกัด 4096) โดยไม่ตัดกลางบล็อก */
export function chunkBlocks(blocks: string[], limit = 3800): string[] {
  const out: string[] = [];
  let cur = "";
  for (const b of blocks) {
    const next = cur ? `${cur}\n${b}` : b;
    if (next.length > limit && cur) {
      out.push(cur);
      cur = b;
    } else {
      cur = next;
    }
  }
  if (cur) out.push(cur);
  return out;
}

function relativeLabel(days: number): string {
  if (days === 0) return "วันนี้";
  if (days === 1) return "พรุ่งนี้";
  return `อีก ${days} วัน`;
}

/** ข้อความแจ้งเตือนอัตโนมัติ: จัดกลุ่มตามจำนวนวันล่วงหน้า (วันนี้ → 7 วัน → 15 วัน) */
export function buildReminderMessages(
  items: { ev: ScheduleEvent; days: number }[],
  todayStr: string,
  opts: { showOwner: boolean; ownerNames?: Map<string, string> },
): string[] {
  const blocks: string[] = [`🔔 <b>แจ้งเตือนนัดหมาย</b>`, `<i>ประจำวันที่ ${formatThaiDate(new Date(`${todayStr}T00:00:00+07:00`))}</i>`];
  const dayKeys = [...new Set(items.map((i) => i.days))].sort((a, b) => a - b);

  for (const days of dayKeys) {
    const group = items.filter((i) => i.days === days).sort((a, b) => a.ev.event_date.localeCompare(b.ev.event_date));
    const icon = days === 0 ? "🚨" : days <= 7 ? "⏰" : "📌";
    const dateLabel = formatThaiDate(new Date(`${addDays(todayStr, days)}T00:00:00+07:00`));
    blocks.push(`\n${icon} <b>${days === 0 ? "นัดวันนี้" : `อีก ${days} วันถึงนัด`}</b> (${dateLabel})`);
    for (const { ev } of group) blocks.push(eventBlock(ev, opts));
  }
  return chunkBlocks(blocks);
}

/** ข้อความตอบคำถามรายการนัด: จัดกลุ่มตามวัน */
export function buildListMessages(
  title: string,
  events: ScheduleEvent[],
  todayStr: string,
  opts: { showOwner: boolean; ownerNames?: Map<string, string>; omitted?: number; emptyText?: string },
): string[] {
  const blocks: string[] = [`📅 <b>${escapeHtml(title)}</b>`];
  if (events.length === 0) {
    blocks.push(opts.emptyText ?? "ไม่มีนัดหมายในช่วงนี้ 🎉");
    return chunkBlocks(blocks);
  }

  let currentDay = "";
  for (const ev of [...events].sort((a, b) => a.event_date.localeCompare(b.event_date))) {
    const day = bkkDateString(new Date(ev.event_date));
    if (day !== currentDay) {
      currentDay = day;
      const label = formatThaiDate(new Date(`${day}T00:00:00+07:00`));
      blocks.push(`\n🗓 <b>${label}</b> (${relativeLabel(dayDiff(todayStr, day))})`);
    }
    blocks.push(eventBlock(ev, opts));
  }
  if (opts.omitted && opts.omitted > 0) blocks.push(`\n…และอีก ${opts.omitted} นัด (แสดงเฉพาะที่ใกล้ที่สุด)`);
  return chunkBlocks(blocks);
}
