// =============================================================
// api/telegram.js — เชื่อมบัญชีกับ Telegram และสถานะกลุ่มแจ้งเตือนของสำนักงาน
// =============================================================
// ตัวส่งแจ้งเตือนและตัวบอตอยู่ฝั่งเซิร์ฟเวอร์ (supabase/functions/) — โทเคนบอตไม่อยู่ในโค้ดหน้าเว็บเลย
// ไฟล์นี้ทำแค่: ขอรหัสเชื่อมบัญชี, ดู/ยกเลิกการเชื่อมของตัวเอง, ดู/ยกเลิกกลุ่มของสำนักงาน
import { supabaseClient } from "../config.js";

export async function getMyTelegramLink(userId) {
  const { data, error } = await supabaseClient
    .from("telegram_links")
    .select("telegram_username, linked_at")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw error;
  return data; // null ถ้ายังไม่ได้เชื่อม
}

/** ขอรหัสเชื่อมบัญชี (ใช้ครั้งเดียว อายุ 10 นาที) */
export async function createTelegramLinkCode() {
  const { data, error } = await supabaseClient.rpc("create_telegram_link_code");
  if (error) throw error;
  const row = Array.isArray(data) ? data[0] : data;
  return { code: row.out_code, expiresAt: row.out_expires_at };
}

export async function unlinkMyTelegram(userId) {
  const { error } = await supabaseClient.from("telegram_links").delete().eq("user_id", userId);
  if (error) throw error;
}

/** กลุ่ม Telegram ของสำนักงานถูกตั้งไว้หรือยัง (ตั้งโดยส่ง /setgroup ในกลุ่ม) */
export async function isOrgTelegramGroupSet(organizationId) {
  const { data, error } = await supabaseClient
    .from("organizations")
    .select("telegram_group_chat_id")
    .eq("organization_id", organizationId)
    .maybeSingle();
  if (error) throw error;
  return data?.telegram_group_chat_id != null;
}

export async function clearTelegramGroup() {
  const { error } = await supabaseClient.rpc("clear_telegram_group");
  if (error) throw error;
}
