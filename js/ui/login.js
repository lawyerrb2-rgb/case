// =============================================================
// ui/login.js — หน้าจอเข้าสู่ระบบ
// =============================================================
import {
  signInWithPassword,
  signOut,
  signUpWithPassword,
  requestPasswordReset,
  updatePassword,
  getCurrentSession,
  signOutOtherSessions,
} from "../api/auth.js";
import { USER_ROLES } from "../config.js";
import { validateNewPassword, PASSWORD_MIN_LENGTH } from "../utils.js";

const SCREEN_IDS = ["loginScreen", "pendingScreen", "passwordResetScreen", "appShell"];

/** แสดงหน้าจอเดียว ซ่อนที่เหลือทั้งหมด */
function showOnly(screenId) {
  SCREEN_IDS.forEach((id) => document.getElementById(id).classList.toggle("hidden", id !== screenId));
}

export const showLoginScreen = () => showOnly("loginScreen");
export const showPendingScreen = () => showOnly("pendingScreen");
export const showAppShell = () => showOnly("appShell");
export const showPasswordResetScreen = () => showOnly("passwordResetScreen");

export function renderUserBadge({ fullName, nickname, role }) {
  // แสดงชื่อ (ไม่ใช่อีเมล) มุมขวาบน — ผู้ใช้ที่ยังไม่กรอกชื่อจะเห็นอีเมลชั่วคราวจนกว่าจะกรอก
  document.getElementById("userBadgeName").textContent = nickname ? `${fullName} (${nickname})` : fullName || "";
  document.getElementById("userBadgeRole").textContent = USER_ROLES[role] || role || "";
}

export function initLoginForm(onLoginSuccess) {
  const form = document.getElementById("loginForm");
  const errorBox = document.getElementById("loginError");
  const submitBtn = document.getElementById("btnLoginSubmit");

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    errorBox.classList.add("hidden");
    submitBtn.disabled = true;
    submitBtn.textContent = "กำลังเข้าสู่ระบบ...";

    const email = document.getElementById("login_email").value.trim();
    const password = document.getElementById("login_password").value;

    try {
      await signInWithPassword(email, password);
      form.reset();
      await onLoginSuccess();
    } catch (err) {
      errorBox.textContent = "❌ อีเมลหรือรหัสผ่านไม่ถูกต้อง";
      errorBox.classList.remove("hidden");
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = "เข้าสู่ระบบ";
    }
  });
}

export function initLogoutButton(onLoggedOut) {
  const handler = async () => {
    await signOut();
    onLoggedOut();
  };
  document.getElementById("btnLogout").addEventListener("click", handler);
  document.getElementById("btnLogoutFromPending").addEventListener("click", handler);
}

/** สลับฟอร์มบนหน้าล็อกอิน: login | signup | forgot */
export function setAuthView(view) {
  document.getElementById("loginForm").classList.toggle("hidden", view !== "login");
  document.getElementById("signupForm").classList.toggle("hidden", view !== "signup");
  document.getElementById("forgotForm").classList.toggle("hidden", view !== "forgot");
  document.getElementById("btnToggleSignup").textContent =
    view === "login" ? "ยังไม่มีบัญชี? สมัครสมาชิกใหม่ (สำหรับผู้ที่ได้รับคำเชิญแล้ว)" : "← กลับไปหน้าเข้าสู่ระบบ";
  ["loginError", "signupError", "signupSuccess", "forgotError", "forgotSuccess"].forEach((id) =>
    document.getElementById(id).classList.add("hidden")
  );
}

export function initSignupForm(onLoginSuccess) {
  const toggleBtn = document.getElementById("btnToggleSignup");
  const loginForm = document.getElementById("loginForm");
  const signupForm = document.getElementById("signupForm");

  // ปุ่มสลับ: หน้าเข้าสู่ระบบ → ไปสมัครสมาชิก / หน้าสมัครหรือลืมรหัสผ่าน → กลับหน้าเข้าสู่ระบบ
  toggleBtn.addEventListener("click", () => setAuthView(loginForm.classList.contains("hidden") ? "login" : "signup"));
  document.getElementById("btnShowForgot").addEventListener("click", () => setAuthView("forgot"));

  signupForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const errorBox = document.getElementById("signupError");
    const successBox = document.getElementById("signupSuccess");
    const submitBtn = document.getElementById("btnSignupSubmit");
    errorBox.classList.add("hidden");
    successBox.classList.add("hidden");
    submitBtn.disabled = true;
    submitBtn.textContent = "กำลังสมัครสมาชิก...";

    const firstName = document.getElementById("signup_first_name").value.trim();
    const lastName = document.getElementById("signup_last_name").value.trim();
    const nickname = document.getElementById("signup_nickname").value.trim();
    const email = document.getElementById("signup_email").value.trim();
    const password = document.getElementById("signup_password").value;

    try {
      const session = await signUpWithPassword({ email, password, firstName, lastName, nickname });
      if (session) {
        // บาง Supabase project ปิด "Confirm email" ไว้ ทำให้ signUp ได้ session
        // ทันที — พาเข้าแอปเลยโดยไม่ต้องรอยืนยันอีเมล
        signupForm.reset();
        await onLoginSuccess();
      } else {
        successBox.textContent = "✅ สมัครสมาชิกสำเร็จ กรุณาตรวจสอบอีเมลเพื่อยืนยันตัวตนก่อนเข้าสู่ระบบ";
        successBox.classList.remove("hidden");
        signupForm.reset();
      }
    } catch (err) {
      errorBox.textContent = "❌ " + err.message;
      errorBox.classList.remove("hidden");
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = "สมัครสมาชิก";
    }
  });
}

// -------------------------------------------------------------
// ลืมรหัสผ่าน: ขอลิงก์ตั้งรหัสใหม่ทางอีเมล
// -------------------------------------------------------------
export function initForgotPasswordForm() {
  const form = document.getElementById("forgotForm");
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const errorBox = document.getElementById("forgotError");
    const successBox = document.getElementById("forgotSuccess");
    const submitBtn = document.getElementById("btnForgotSubmit");
    errorBox.classList.add("hidden");
    successBox.classList.add("hidden");
    submitBtn.disabled = true;
    submitBtn.textContent = "กำลังส่งอีเมล...";

    try {
      await requestPasswordReset(document.getElementById("forgot_email").value.trim());
      // ข้อความเหมือนกันไม่ว่าอีเมลจะมีบัญชีหรือไม่ — ไม่เปิดเผยว่าอีเมลใดอยู่ในระบบ
      successBox.textContent =
        "✅ ถ้าอีเมลนี้มีบัญชีในระบบ จะได้รับลิงก์ตั้งรหัสผ่านใหม่ภายในไม่กี่นาที (ตรวจสอบกล่องจดหมายขยะด้วย) ลิงก์ใช้ได้ครั้งเดียวและมีอายุจำกัด";
      successBox.classList.remove("hidden");
      form.reset();
    } catch (err) {
      const tooMany = err.status === 429 || /rate limit/i.test(err.message || "");
      errorBox.textContent = tooMany
        ? "⚠️ ขอลิงก์ถี่เกินไป กรุณารอสักครู่แล้วลองใหม่"
        : "❌ ส่งอีเมลไม่สำเร็จ กรุณาลองใหม่อีกครั้ง หรือติดต่อผู้ดูแลระบบ";
      errorBox.classList.remove("hidden");
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = "ส่งลิงก์ตั้งรหัสผ่านใหม่";
    }
  });
}

// -------------------------------------------------------------
// หน้าตั้งรหัสผ่านใหม่ (เปิดจากลิงก์ในอีเมลรีเซ็ตรหัสผ่าน)
// -------------------------------------------------------------
export function initPasswordResetScreen({ onDone, onCancel }) {
  document.getElementById("reset_new_password").minLength = PASSWORD_MIN_LENGTH;
  document.getElementById("btnPasswordResetCancel").addEventListener("click", onCancel);

  document.getElementById("passwordResetForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const errorBox = document.getElementById("passwordResetError");
    const submitBtn = document.getElementById("btnPasswordResetSubmit");
    errorBox.classList.add("hidden");

    const password = document.getElementById("reset_new_password").value;
    const problem = validateNewPassword(password, document.getElementById("reset_confirm_password").value);
    if (problem) {
      errorBox.textContent = "⚠️ " + problem;
      errorBox.classList.remove("hidden");
      return;
    }

    submitBtn.disabled = true;
    submitBtn.textContent = "กำลังบันทึก...";
    try {
      // ลิงก์จากอีเมลสร้าง session ชั่วคราวให้ — ถ้าไม่มี แปลว่าลิงก์หมดอายุหรือถูกใช้ไปแล้ว
      if (!(await getCurrentSession())) throw new Error("ลิงก์หมดอายุหรือถูกใช้ไปแล้ว กรุณาขอลิงก์ใหม่ที่หน้าเข้าสู่ระบบ");
      await updatePassword(password);
      await signOutOtherSessions();
      document.getElementById("passwordResetForm").reset();
      await onDone();
    } catch (err) {
      errorBox.textContent = "❌ " + err.message;
      errorBox.classList.remove("hidden");
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = "บันทึกรหัสผ่านใหม่";
    }
  });
}
