// การเข้าถึงฐานข้อมูลของ Edge Function (ใช้ service role ซึ่งข้าม RLS)
// ⚠️ เพราะข้าม RLS ทุก query ที่ตอบผู้ใช้ "ต้อง" กรอง organization_id เองเสมอ
import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2";
import type { ScheduleEvent } from "./format.ts";

export function serviceClient(): SupabaseClient {
  const url = Deno.env.get("SUPABASE_URL");
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) throw new Error("ไม่พบ SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY");
  return createClient(url, key, { auth: { persistSession: false } });
}

const CASE_COLUMNS = "black_number, red_number, court_name, assigned_lawyer_id";

// deno-lint-ignore no-explicit-any
function toEvent(r: any): ScheduleEvent {
  const c = Array.isArray(r.cases) ? r.cases[0] : r.cases;
  return {
    event_id: String(r.event_id),
    event_date: r.event_date,
    event_type: r.event_type,
    organization_id: r.organization_id,
    case_id: r.case_id,
    black_number: c?.black_number ?? "—",
    red_number: c?.red_number ?? null,
    court_name: c?.court_name ?? "—",
    assigned_lawyer_id: c?.assigned_lawyer_id ?? null,
  };
}

/** นัดที่ยังไม่เสร็จสิ้นในช่วงเวลา [fromIso, toIso) — orgId ว่าง = ทุกสำนักงาน (ใช้เฉพาะตัวส่งแจ้งเตือนอัตโนมัติ) */
export async function fetchSchedules(
  sb: SupabaseClient,
  q: { orgId?: string; fromIso: string; toIso?: string; caseIds?: string[]; assignedTo?: string; limit: number },
): Promise<ScheduleEvent[]> {
  let query = sb
    .from("schedules")
    .select(`event_id, event_date, event_type, organization_id, case_id, cases${q.assignedTo ? "!inner" : ""} ( ${CASE_COLUMNS} )`)
    .eq("is_completed", false)
    .gte("event_date", q.fromIso)
    .order("event_date", { ascending: true })
    .limit(q.limit);
  if (q.orgId) query = query.eq("organization_id", q.orgId);
  if (q.toIso) query = query.lt("event_date", q.toIso);
  if (q.caseIds) query = query.in("case_id", q.caseIds);
  if (q.assignedTo) query = query.eq("cases.assigned_lawyer_id", q.assignedTo);

  const { data, error } = await query;
  if (error) throw new Error("ดึงนัดหมายไม่สำเร็จ: " + error.message);
  return (data ?? []).map(toEvent);
}

/** ชื่อทนาย (พร้อมชื่อเล่น) ตามรหัสผู้ใช้ */
export async function fetchOwnerNames(sb: SupabaseClient, userIds: string[]): Promise<Map<string, string>> {
  const ids = [...new Set(userIds.filter(Boolean))];
  const names = new Map<string, string>();
  if (ids.length === 0) return names;
  const { data, error } = await sb.from("profiles").select("user_id, full_name, nickname").in("user_id", ids);
  if (error) throw new Error("ดึงชื่อผู้ใช้ไม่สำเร็จ: " + error.message);
  for (const p of data ?? []) names.set(p.user_id, p.nickname ? `${p.full_name} (${p.nickname})` : p.full_name);
  return names;
}
