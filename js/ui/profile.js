// =============================================================
// ui/profile.js — โปรไฟล์ของฉัน (ชื่อจริง นามสกุล ชื่อเล่น)
// =============================================================
// ผู้ใช้ที่ยังไม่เคยกรอกชื่อ (เช่น สร้างจาก Supabase Studio ที่มีแต่อีเมล) จะถูกบังคับ
// ให้กรอกก่อนใช้งานต่อ (โหมด required: ไม่มีปุ่มปิด/ยกเลิก) เพื่อให้ทุกคนในสำนักงาน
// รู้ว่าอีเมลไหนเป็นทนายความคนใด
import { updateMyProfile } from "../api/members.js";
import { getMyTelegramLink, createTelegramLinkCode, unlinkMyTelegram } from "../api/telegram.js";
import { TELEGRAM_BOT_USERNAME } from "../config.js";
import { state } from "../state.js";
import { getFormValue, showToast, validateNewPassword, PASSWORD_MIN_LENGTH } from "../utils.js";
import { verifyCurrentPassword, updatePassword, signOutOtherSessions } from "../api/auth.js";
import { renderUserBadge } from "./login.js";

let onSaved = async () => {};
let requiredMode = false;

export function initProfileModal(afterSave) {
  onSaved = afterSave;
  document.getElementById("btnOpenProfile").addEventListener("click", () => openProfileModal({ required: false }));
  document.getElementById("btnCloseProfileModal").addEventListener("click", closeProfileModal);
  document.getElementById("btnCancelProfileModal").addEventListener("click", closeProfileModal);
  document.getElementById("profileForm").addEventListener("submit", handleSaveProfile);
  document.getElementById("pw_new").minLength = PASSWORD_MIN_LENGTH;
  document.getElementById("btnChangePassword").addEventListener("click", handleChangePassword);
  document.getElementById("btnCreateTelegramCode").addEventListener("click", handleCreateTelegramCode);
  document.getElementById("btnUnlinkTelegram").addEventListener("click", handleUnlinkTelegram);
}

// -------------------------------------------------------------
// เชื่อมบัญชีกับ Telegram (รับแจ้งเตือนนัดหมาย + ถามนัดผ่านบอต)
// -------------------------------------------------------------
async function refreshTelegramSection() {
  const status = document.getElementById("telegramStatus");
  document.getElementById("telegramCodeBox").classList.add("hidden");
  try {
    const link = await getMyTelegramLink(state.currentUser.userId);
    document.getElementById("btnUnlinkTelegram").classList.toggle("hidden", !link);
    document.getElementById("btnCreateTelegramCode").textContent = link ? "เชื่อมบัญชี Telegram อื่น" : "สร้างรหัสเชื่อม Telegram";
    status.textContent = link
      ? `✅ เชื่อมกับ Telegram แล้ว${link.telegram_username ? ` (@${link.telegram_username})` : ""} — จะได้รับแจ้งเตือนนัดของคดีที่คุณรับผิดชอบ`
      : "ยังไม่ได้เชื่อม — เชื่อมแล้วจะได้รับแจ้งเตือนล่วงหน้า 15 วัน, 7 วัน และในวันนัด และถามนัดผ่านบอตได้";
  } catch (err) {
    status.textContent = "❌ ตรวจสอบสถานะไม่สำเร็จ: " + err.message;
  }
}

async function handleCreateTelegramCode() {
  try {
    const { code } = await createTelegramLinkCode();
    document.getElementById("telegramCodeValue").textContent = `${code.slice(0, 4)}-${code.slice(4)}`;
    const bot = TELEGRAM_BOT_USERNAME ? `@${TELEGRAM_BOT_USERNAME}` : "บอตของสำนักงาน";
    document.getElementById("telegramCodeHelp").textContent =
      `เปิดแชตส่วนตัวกับ ${bot} แล้วส่ง /link ${code} — รหัสใช้ได้ครั้งเดียวภายใน 10 นาที`;
    document.getElementById("telegramCodeBox").classList.remove("hidden");
  } catch (err) {
    showToast("❌ สร้างรหัสไม่สำเร็จ: " + err.message, "error");
  }
}

async function handleUnlinkTelegram() {
  if (!confirm("ยกเลิกการเชื่อม Telegram? จะไม่ได้รับแจ้งเตือนส่วนตัวอีกจนกว่าจะเชื่อมใหม่")) return;
  try {
    await unlinkMyTelegram(state.currentUser.userId);
    showToast("✅ ยกเลิกการเชื่อม Telegram แล้ว");
    await refreshTelegramSection();
  } catch (err) {
    showToast("❌ ยกเลิกไม่สำเร็จ: " + err.message, "error");
  }
}

export function openProfileModal({ required }) {
  requiredMode = required;
  const u = state.currentUser;

  // ผู้ใช้เก่าที่เคยกรอกชื่อรวมช่องเดียว (ไม่ใช่อีเมล) → แยกคำแรก/ที่เหลือมาเป็นค่าแนะนำ
  let first = u.firstName || "";
  let last = u.lastName || "";
  if (!first && !last && u.fullName && !u.fullName.includes("@")) {
    const [head, ...rest] = u.fullName.trim().split(/\s+/);
    first = head || "";
    last = rest.join(" ");
  }

  document.getElementById("profile_first_name").value = first;
  document.getElementById("profile_last_name").value = last;
  document.getElementById("profile_nickname").value = u.nickname || "";
  document.getElementById("profile_email_display").textContent = u.email || "";

  ["pw_current", "pw_new", "pw_confirm"].forEach((id) => (document.getElementById(id).value = ""));
  document.getElementById("pwChangeError").classList.add("hidden");
  document.getElementById("profileRequiredHint").classList.toggle("hidden", !required);
  document.getElementById("btnCloseProfileModal").classList.toggle("hidden", required);
  document.getElementById("btnCancelProfileModal").classList.toggle("hidden", required);
  document.getElementById("profileModal").classList.remove("hidden");
  refreshTelegramSection();
}

function closeProfileModal() {
  if (requiredMode) return; // โหมดบังคับกรอก ปิดไม่ได้จนกว่าจะบันทึกสำเร็จ
  document.getElementById("profileModal").classList.add("hidden");
}

async function handleSaveProfile(e) {
  e.preventDefault();
  const firstName = getFormValue("profile_first_name");
  const lastName = getFormValue("profile_last_name");
  const nickname = getFormValue("profile_nickname");

  if (!firstName || !lastName) {
    showToast("⚠️ กรุณากรอกชื่อจริงและนามสกุล", "error");
    return;
  }

  try {
    const saved = await updateMyProfile(state.currentUser.userId, { firstName, lastName, nickname });
    Object.assign(state.currentUser, {
      fullName: saved.full_name,
      firstName: saved.first_name,
      lastName: saved.last_name,
      nickname: saved.nickname,
    });
    requiredMode = false;
    document.getElementById("profileModal").classList.add("hidden");
    renderUserBadge(state.currentUser);
    showToast("✅ บันทึกข้อมูลส่วนตัวเรียบร้อย");
    await onSaved(); // รีเฟรชตารางคดี/หน้าอื่นที่แสดงชื่อทนายผู้รับผิดชอบ
  } catch (err) {
    showToast("❌ บันทึกไม่สำเร็จ: " + err.message, "error");
  }
}

// -------------------------------------------------------------
// เปลี่ยนรหัสผ่าน (ผู้ใช้ที่ล็อกอินอยู่)
// -------------------------------------------------------------
async function handleChangePassword() {
  const errorBox = document.getElementById("pwChangeError");
  const btn = document.getElementById("btnChangePassword");
  errorBox.classList.add("hidden");
  const fail = (msg) => {
    errorBox.textContent = msg;
    errorBox.classList.remove("hidden");
  };

  const current = document.getElementById("pw_current").value;
  const next = document.getElementById("pw_new").value;
  const confirm = document.getElementById("pw_confirm").value;

  if (!current) return fail("⚠️ กรุณากรอกรหัสผ่านปัจจุบัน");
  const problem = validateNewPassword(next, confirm);
  if (problem) return fail("⚠️ " + problem);
  if (next === current) return fail("⚠️ รหัสผ่านใหม่ต้องไม่ซ้ำกับรหัสผ่านปัจจุบัน");
  if (!state.currentUser.email) return fail("❌ ไม่พบอีเมลของบัญชี กรุณาออกจากระบบแล้วเข้าใหม่");

  btn.disabled = true;
  btn.textContent = "กำลังบันทึก...";
  try {
    // ยืนยันรหัสเดิมก่อนเสมอ (กันคนที่นั่งเครื่องที่ล็อกอินค้างไว้เปลี่ยนรหัสทิ้ง)
    try {
      await verifyCurrentPassword(state.currentUser.email, current);
    } catch {
      return fail("❌ รหัสผ่านปัจจุบันไม่ถูกต้อง");
    }
    await updatePassword(next);
    await signOutOtherSessions(); // อุปกรณ์อื่นที่ล็อกอินค้างอยู่ต้องเข้าสู่ระบบใหม่ด้วยรหัสใหม่
    ["pw_current", "pw_new", "pw_confirm"].forEach((id) => (document.getElementById(id).value = ""));
    showToast("🔐 เปลี่ยนรหัสผ่านเรียบร้อยแล้ว");
  } catch (err) {
    fail("❌ เปลี่ยนรหัสผ่านไม่สำเร็จ: " + err.message);
  } finally {
    btn.disabled = false;
    btn.textContent = "เปลี่ยนรหัสผ่าน";
  }
}
