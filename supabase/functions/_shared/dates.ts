// ยูทิลิตี้วันที่แบบเวลาไทย (UTC+7 ตลอดปี ไม่มี daylight saving)
// ทุกฟังก์ชันรับ/คืนวันที่เป็นสตริง "YYYY-MM-DD" ของ "ปฏิทินไทย" เพื่อไม่ให้วันเพี้ยนตามเขตเวลาของเซิร์ฟเวอร์ (UTC)

export const TZ = "Asia/Bangkok";
const BKK_OFFSET_MS = 7 * 60 * 60 * 1000;

/** วันที่ตามปฏิทินไทยของช่วงเวลา d เช่น 2026-12-09T20:00:00Z -> "2026-12-10" */
export function bkkDateString(d: Date): string {
  return new Date(d.getTime() + BKK_OFFSET_MS).toISOString().slice(0, 10);
}

/** เวลา 00:00 น. (ไทย) ของวันที่ที่ระบุ */
export function bkkDayStart(dateStr: string): Date {
  return new Date(`${dateStr}T00:00:00+07:00`);
}

export function addDays(dateStr: string, n: number): string {
  const d = new Date(`${dateStr}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** จำนวนวันจาก fromStr ไป toStr (toStr - fromStr) */
export function dayDiff(fromStr: string, toStr: string): number {
  const a = Date.parse(`${fromStr}T00:00:00Z`);
  const b = Date.parse(`${toStr}T00:00:00Z`);
  return Math.round((b - a) / 86_400_000);
}

/** วันแรกของเดือนที่ n เดือนถัดไป (n=0 คือเดือนของ dateStr) */
export function monthStart(dateStr: string, n = 0): string {
  const [y, m] = dateStr.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return d.toISOString().slice(0, 10);
}
