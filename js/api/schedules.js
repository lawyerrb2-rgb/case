// =============================================================
// api/schedules.js — เลเยอร์เข้าถึงข้อมูล "วันนัดหมาย" (ตาราง schedules)
// =============================================================
import { supabaseClient } from "../config.js";
import { startOfTodayIso, startOfTomorrowIso } from "../utils.js";

/**
 * นัดหมายตั้งแต่ต้นวันนี้เป็นต้นไปที่ยังไม่เสร็จสิ้น เรียงใกล้สุดก่อน แบ่งหน้า
 * (นัดของวันนี้แสดงตลอดทั้งวันจนหมดวัน แม้เวลานัดจะผ่านไปแล้ว)
 * (ใช้กับกล่อง "กำหนดนัดหมายสำคัญที่กำลังจะถึง" บนแดชบอร์ด)
 */
export async function listUpcomingSchedulesPaged({ page = 1, pageSize = 5 } = {}) {
  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;
  const { data, error, count } = await supabaseClient
    .from("schedules")
    .select(`event_date, event_type, case_id, cases ( black_number, red_number, court_name )`, { count: "exact" })
    .gte("event_date", startOfTodayIso())
    .eq("is_completed", false)
    .order("event_date", { ascending: true })
    .range(from, to);
  if (error) throw error;
  return { schedules: data || [], totalCount: count || 0 };
}

/** นัดหมายตั้งแต่ต้นวันนี้เป็นต้นไปภายในช่วงเวลาที่กำหนด (ใช้กับมุมมองปฏิทินรายเดือน) */
export async function listUpcomingSchedulesInRange(startIso, endIso) {
  const todayStartIso = startOfTodayIso();
  const { data, error } = await supabaseClient
    .from("schedules")
    .select(`event_id, event_date, event_type, notes, case_id, cases ( case_id, black_number, red_number, court_name, plaintiff_name, defendant_name, charge, description )`)
    .gte("event_date", startIso > todayStartIso ? startIso : todayStartIso)
    .lt("event_date", endIso)
    .eq("is_completed", false)
    .order("event_date", { ascending: true });
  if (error) throw error;
  return data || [];
}

/** ใช้ map เอาวันนัดล่าสุดของแต่ละคดีมาแปะในตารางคดีความหลัก */
export async function listAllSchedulesForCaseMapping() {
  const { data, error } = await supabaseClient
    .from("schedules")
    .select("case_id, event_date, event_type")
    .order("event_date", { ascending: false });
  if (error) throw error;
  return data || [];
}

/** นัดหมายทั้งหมดของคดีหนึ่งคดี เรียงตามลำดับที่สร้าง (นัดแรกสุดอยู่บน) */
export async function listSchedulesByCase(caseId) {
  const { data, error } = await supabaseClient
    .from("schedules")
    .select("event_id, event_date, event_type")
    .eq("case_id", caseId)
    .order("created_at", { ascending: true });
  if (error) throw error;
  return data || [];
}

export async function createSchedule({ caseId, eventDateIso, eventType, notes = null, remindDays = 7, organizationId }) {
  const { error } = await supabaseClient.from("schedules").insert([
    {
      case_id: caseId,
      event_date: eventDateIso,
      event_type: eventType,
      notes,
      remind_days: remindDays,
      is_completed: false,
      // ต้องแนบให้ตรงกับผู้ login อยู่ ไม่งั้น RLS with-check จะปฏิเสธ insert
      organization_id: organizationId,
    },
  ]);
  if (error) throw error;
}

export async function updateSchedule(eventId, { eventDateIso, eventType }) {
  const { error } = await supabaseClient
    .from("schedules")
    .update({ event_date: eventDateIso, event_type: eventType })
    .eq("event_id", eventId);
  if (error) throw error;
}

/** ค้นหารหัสคดีที่มีนัดหมายภายในวันนี้ (ใช้กับตัวช่วยค้นหาในหน้าลงนัดเพิ่ม) */
export async function findCaseIdsWithScheduleToday() {
  // ใช้ขอบเขตวันตามเวลาท้องถิ่น (เดิมใช้วันที่ UTC ทำให้ช่วง 00:00-07:00 ของไทยได้ผิดวัน)
  const { data, error } = await supabaseClient
    .from("schedules")
    .select("case_id")
    .gte("event_date", startOfTodayIso())
    .lt("event_date", startOfTomorrowIso());
  if (error) throw error;
  return [...new Set((data || []).map((s) => s.case_id))];
}

/** ค้นหารหัสคดีจากคำสำคัญของประเภทนัดหมาย */
export async function findCaseIdsByScheduleTypeKeyword(keyword) {
  const { data, error } = await supabaseClient.from("schedules").select("case_id").ilike("event_type", `%${keyword}%`);
  if (error) throw error;
  return [...new Set((data || []).map((s) => s.case_id))];
}
