// =============================================================
// api/auth.js — เข้าสู่ระบบ/ออกจากระบบ + ดึงโปรไฟล์ (สำนักงาน + บทบาท)
// =============================================================
// จุดสำคัญ: หน้าเว็บเดิมไม่มีการ login เลย ANON KEY ตรงนี้ไม่ได้เปลี่ยน
// (ยังเป็นค่าเดิมที่ปลอดภัยเมื่อคู่กับ RLS แล้ว) สิ่งที่เปลี่ยนคือทุก
// การอ่าน/เขียนข้อมูลตอนนี้ต้องมี session ของ Supabase Auth แนบไปด้วย
// ไม่งั้น RLS (sql/002_row_level_security.sql) จะปฏิเสธ query ทั้งหมด
import { supabaseClient } from "../config.js";

export async function signInWithPassword(email, password) {
  const { data, error } = await supabaseClient.auth.signInWithPassword({ email, password });
  if (error) throw error;
  return data.session;
}

/**
 * สมัครสมาชิกใหม่ — ตัว trigger ในฐานข้อมูล (handle_new_auth_user, ดู
 * sql/006_invites_and_admin.sql) จะจับคู่อีเมลนี้กับคำเชิญที่ admin/partner
 * สร้างไว้ล่วงหน้าโดยอัตโนมัติ ถ้าไม่มีคำเชิญตรงกัน ผู้ใช้จะได้ role
 * 'pending' และเข้าใช้งานอะไรไม่ได้จนกว่า admin จะดึงเข้าสำนักงานเอง
 * คืนค่า session ถ้าโปรเจกต์ปิด "Confirm email" ไว้ (ได้ session ทันที)
 * หรือ null ถ้าต้องรอกดยืนยันจากอีเมลก่อน
 */
export async function signUpWithPassword({ email, password, firstName, lastName, nickname }) {
  const { data, error } = await supabaseClient.auth.signUp({
    email,
    password,
    // trigger handle_new_auth_user (sql/010) อ่านค่าเหล่านี้ไปสร้างโปรไฟล์
    options: { data: { first_name: firstName, last_name: lastName, nickname: nickname || null } },
  });
  if (error) throw error;
  return data.session;
}

export async function signOut() {
  const { error } = await supabaseClient.auth.signOut();
  if (error) throw error;
}

export async function getCurrentSession() {
  const { data, error } = await supabaseClient.auth.getSession();
  if (error) throw error;
  return data.session;
}

/** เรียกทุกครั้งที่ session เปลี่ยน (login/logout/refresh token) */
export function onAuthStateChange(callback) {
  const { data } = supabaseClient.auth.onAuthStateChange((event, session) => callback(session, event));
  return data.subscription;
}

/**
 * ดึงโปรไฟล์ (สำนักงาน, บทบาท, ชื่อ-นามสกุล, ชื่อเล่น, อีเมล) ของผู้ใช้ที่ login อยู่
 * แถวนี้ถูกสร้างอัตโนมัติตอนสมัครสมาชิกโดย trigger handle_new_auth_user()
 * (ดู sql/001_multi_tenant_schema.sql ข้อ 5)
 */
export async function fetchMyProfile(userId) {
  const { data, error } = await supabaseClient
    .from("profiles")
    .select("user_id, organization_id, role, full_name, first_name, last_name, nickname, email")
    .eq("user_id", userId)
    .single();
  if (error) throw error;
  return data;
}

// -------------------------------------------------------------
// รหัสผ่าน: ลืมรหัส / เปลี่ยนรหัส
// -------------------------------------------------------------
/**
 * ส่งลิงก์ตั้งรหัสผ่านใหม่ทางอีเมล — redirectTo ต้องอยู่ในรายการ Redirect URLs ของ Supabase
 * (Authentication → URL Configuration) ไม่งั้น Supabase จะส่งไปที่ Site URL แทน
 * Supabase ตอบสำเร็จเหมือนกันไม่ว่าอีเมลจะมีบัญชีหรือไม่ (ไม่เปิดเผยว่ามีผู้ใช้นี้อยู่)
 */
export async function requestPasswordReset(email) {
  const redirectTo = `${window.location.origin}${window.location.pathname}`;
  const { error } = await supabaseClient.auth.resetPasswordForEmail(email, { redirectTo });
  if (error) throw error;
}

/** ยืนยันรหัสผ่านปัจจุบันก่อนเปลี่ยน — กันคนที่นั่งเครื่องที่ล็อกอินค้างไว้เปลี่ยนรหัสผ่านทิ้ง */
export async function verifyCurrentPassword(email, password) {
  const { error } = await supabaseClient.auth.signInWithPassword({ email, password });
  if (error) throw error;
}

export async function updatePassword(newPassword) {
  const { error } = await supabaseClient.auth.updateUser({ password: newPassword });
  if (error) throw error;
}

/** ออกจากระบบอุปกรณ์อื่นทั้งหมดหลังเปลี่ยนรหัส (เครื่องปัจจุบันยังล็อกอินอยู่) — ถ้าล้มเหลวไม่ถือเป็นข้อผิดพลาด */
export async function signOutOtherSessions() {
  try {
    await supabaseClient.auth.signOut({ scope: "others" });
  } catch (err) {
    console.warn("ออกจากระบบอุปกรณ์อื่นไม่สำเร็จ:", err.message);
  }
}
