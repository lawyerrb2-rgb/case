// =============================================================
// ui/caseModals.js — หน้าต่าง Pop-up ทั้งหมดที่เกี่ยวกับคดีความ
// =============================================================
import { createCase, updateCase, updateCaseStatus, listAllCasesLite, getCaseById } from "../api/cases.js";
import {
  createSchedule,
  updateSchedule,
  listSchedulesByCase,
  findCaseIdsWithScheduleToday,
  findCaseIdsByScheduleTypeKeyword,
} from "../api/schedules.js";
import { listContactsByCase } from "../api/contacts.js";
import { listActivityForCase } from "../api/activityLog.js";
import { listOrgMembers } from "../api/members.js";
import { uploadCaseDocument, listCaseDocuments, getSignedDownloadUrl, deleteCaseDocument } from "../api/documents.js";
import { state } from "../state.js";
import { getStatusMeta, getContactRoleMeta, canCloseCase } from "../config.js";
import { escapeHtml, formatPersonName, formatDateTimeTH, isoToDateTimeLocalValue, showToast, getFormValue } from "../utils.js";
import { refreshCasesTable } from "./casesTable.js";
import { renderMetrics, renderUpcomingSchedules } from "./dashboard.js";

let onContactAddRequested = () => {};

/** ผูก callback สำหรับปุ่ม "เพิ่มคู่ความในคดีนี้" ที่อยู่ในหน้าต่างรายละเอียดคดี */
export function setContactAddHandler(handler) {
  onContactAddRequested = handler;
}

/** เติม dropdown "มอบหมายให้ทนายความ" ในฟอร์มเพิ่ม/แก้ไขคดี ด้วยสมาชิกในสำนักงาน */
async function populateAssignedLawyerOptions(selectId, selectedUserId) {
  const select = document.getElementById(selectId);
  try {
    const members = await listOrgMembers();
    select.innerHTML = members
      .map((m) => `<option value="${m.user_id}" ${m.user_id === selectedUserId ? "selected" : ""}>${escapeHtml(formatPersonName(m))}</option>`)
      .join("");
  } catch (err) {
    console.error("โหลดรายชื่อทนายความไม่สำเร็จ:", err.message);
  }
}

// -------------------------------------------------------------
// Modal: เพิ่มคดีความใหม่
// -------------------------------------------------------------
export function toggleCaseModal(show) {
  const modal = document.getElementById("caseModal");
  if (show) {
    modal.classList.remove("hidden");
    populateAssignedLawyerOptions("assigned_lawyer_id", state.currentUser.userId);
  } else {
    modal.classList.add("hidden");
    document.getElementById("caseForm").reset();
  }
}

export async function handleCreateCase(e) {
  e.preventDefault();
  const { organizationId, userId } = state.currentUser;
  const caseData = {
    black_number: getFormValue("black_number"),
    red_number: getFormValue("red_number") || null,
    court_name: getFormValue("court_name"),
    case_type: getFormValue("case_type"),
    claim_amount: parseFloat(getFormValue("claim_amount")) || 0,
    charge: getFormValue("charge") || null,
    description: getFormValue("description"),
    judgment_first_instance: getFormValue("judgment_first_instance") || null,
    judgment_appeal: getFormValue("judgment_appeal") || null,
    judgment_supreme: getFormValue("judgment_supreme") || null,
    plaintiff_name: getFormValue("plaintiff_name"),
    defendant_name: getFormValue("defendant_name"),
    client_role: getFormValue("client_role"),
    // จำเป็นต้องแนบมาให้ตรงกับผู้ login อยู่ ไม่งั้น RLS with-check
    // (sql/002_row_level_security.sql) จะปฏิเสธการ insert ทันที
    organization_id: organizationId,
    created_by: userId,
    assigned_lawyer_id: getFormValue("assigned_lawyer_id") || userId,
  };
  const eventDate = getFormValue("event_date");
  const eventType = getFormValue("event_type");

  try {
    const newCase = await createCase(caseData);
    if (newCase) {
      await createSchedule({
        caseId: newCase.case_id,
        eventDateIso: new Date(eventDate).toISOString(),
        eventType,
        organizationId,
      });
    }
    showToast("🎉 บันทึกคดีความและลงปฏิทินวันนัดหมายสำเร็จ!");
    toggleCaseModal(false);
    await Promise.all([refreshCasesTable(), renderUpcomingSchedules(), renderMetrics()]);
  } catch (err) {
    showToast("❌ เกิดข้อผิดพลาดในการบันทึกข้อมูล: " + err.message, "error");
  }
}

// -------------------------------------------------------------
// Modal: แก้ไขคดีความ
// -------------------------------------------------------------
export function toggleEditModal(show) {
  const modal = document.getElementById("editCaseModal");
  if (show) modal.classList.remove("hidden");
  else {
    modal.classList.add("hidden");
    document.getElementById("editCaseForm").reset();
  }
}

export async function openEditModal(listRow) {
  // แถวในตารางไม่มีคำพิพากษา (ข้อความยาว) จึงดึงข้อมูลคดีเต็มตอนเปิดแก้ไข
  let caseRow = listRow;
  try {
    caseRow = await getCaseById(listRow.case_id);
  } catch (err) {
    showToast("❌ โหลดข้อมูลคดีไม่สำเร็จ: " + err.message, "error");
    return;
  }
  document.getElementById("edit_case_id").value = caseRow.case_id;
  document.getElementById("edit_black_number").value = caseRow.black_number;
  document.getElementById("edit_red_number").value = caseRow.red_number || "";
  document.getElementById("edit_court_name").value = caseRow.court_name;
  document.getElementById("edit_case_type").value = caseRow.case_type;
  document.getElementById("edit_claim_amount").value = caseRow.claim_amount || 0;
  document.getElementById("edit_charge").value = caseRow.charge || "";
  document.getElementById("edit_description").value = caseRow.description || "";
  document.getElementById("edit_judgment_first_instance").value = caseRow.judgment_first_instance || "";
  document.getElementById("edit_judgment_appeal").value = caseRow.judgment_appeal || "";
  document.getElementById("edit_judgment_supreme").value = caseRow.judgment_supreme || "";
  // กางส่วนคำพิพากษาให้เห็นเลยถ้ามีข้อมูลอยู่แล้ว
  document.getElementById("editJudgmentsDetails").open = Boolean(
    caseRow.judgment_first_instance || caseRow.judgment_appeal || caseRow.judgment_supreme
  );
  document.getElementById("edit_plaintiff_name").value = caseRow.plaintiff_name || "";
  document.getElementById("edit_defendant_name").value = caseRow.defendant_name || "";
  document.getElementById("edit_client_role").value = caseRow.client_role || "โจทก์";
  await populateAssignedLawyerOptions("edit_assigned_lawyer_id", caseRow.assigned_lawyer_id);

  try {
    const schedules = await listSchedulesByCase(caseRow.case_id);
    if (schedules.length > 0) {
      document.getElementById("edit_event_date").value = isoToDateTimeLocalValue(schedules[0].event_date);
      document.getElementById("edit_event_type").value = schedules[0].event_type;
      document.getElementById("editCaseForm").dataset.firstEventId = schedules[0].event_id;
    } else {
      document.getElementById("edit_event_date").value = "";
      document.getElementById("edit_event_type").value = "";
      delete document.getElementById("editCaseForm").dataset.firstEventId;
    }
  } catch (err) {
    console.error("ไม่สามารถดึงข้อมูลวันนัดเดิมได้:", err.message);
  }

  toggleEditModal(true);
}

export async function handleUpdateCase(e) {
  e.preventDefault();
  const caseId = getFormValue("edit_case_id");
  const caseData = {
    black_number: getFormValue("edit_black_number"),
    red_number: getFormValue("edit_red_number") || null,
    court_name: getFormValue("edit_court_name"),
    case_type: getFormValue("edit_case_type"),
    claim_amount: parseFloat(getFormValue("edit_claim_amount")) || 0,
    charge: getFormValue("edit_charge") || null,
    description: getFormValue("edit_description"),
    judgment_first_instance: getFormValue("edit_judgment_first_instance") || null,
    judgment_appeal: getFormValue("edit_judgment_appeal") || null,
    judgment_supreme: getFormValue("edit_judgment_supreme") || null,
    plaintiff_name: getFormValue("edit_plaintiff_name"),
    defendant_name: getFormValue("edit_defendant_name"),
    client_role: getFormValue("edit_client_role"),
    assigned_lawyer_id: getFormValue("edit_assigned_lawyer_id") || null,
  };
  const eventDateRaw = getFormValue("edit_event_date");
  const eventType = getFormValue("edit_event_type");
  const parsedDate = eventDateRaw ? new Date(eventDateRaw) : null;

  if (!parsedDate || isNaN(parsedDate.getTime())) {
    showToast("⚠️ รูปแบบวันและเวลานัดหมายไม่ถูกต้อง โปรดตรวจสอบอีกครั้ง", "error");
    return;
  }

  try {
    await updateCase(caseId, caseData);

    const firstEventId = document.getElementById("editCaseForm").dataset.firstEventId;
    const eventDateIso = parsedDate.toISOString();
    if (firstEventId) {
      await updateSchedule(firstEventId, { eventDateIso, eventType });
    } else {
      await createSchedule({ caseId, eventDateIso, eventType, organizationId: state.currentUser.organizationId });
    }

    showToast("🎉 แก้ไขข้อมูลคดีความและกำหนดนัดหมายเรียบร้อยแล้ว!");
    toggleEditModal(false);
    await Promise.all([refreshCasesTable(), renderUpcomingSchedules(), renderMetrics()]);
  } catch (err) {
    console.error("Update Error Logs:", err);
    showToast("❌ เกิดข้อผิดพลาดในการแก้ไขข้อมูล: " + err.message, "error");
  }
}

// -------------------------------------------------------------
// Modal: อัปเดตสถานะคดีความ (ค้นหาแบบพิมพ์กรองสด)
// -------------------------------------------------------------
export async function toggleStatusModal(show) {
  const modal = document.getElementById("statusModal");
  const dropdownList = document.getElementById("statusCaseDropdownList");

  if (show) {
    modal.classList.remove("hidden");
    document.getElementById("status_case_search").value = "";
    document.getElementById("status_case_id").value = "";
    dropdownList.innerHTML = '<div class="p-3 text-center text-slate-400 text-xs">⏳ กำลังเตรียมฐานข้อมูลคดีความ...</div>';
    dropdownList.classList.remove("hidden");

    // ผู้ช่วยทนายความ (paralegal)/ทนายความทั่วไปปิดสำนวนคดีถาวรไม่ได้
    // (สอดคล้องกับ RLS policy "cases_update_same_org" ในฐานข้อมูล) — ซ่อน
    // ตัวเลือกนี้ไว้เพื่อไม่ให้กดแล้วเจอ error ที่อธิบายไม่ได้จาก RLS
    const closedOption = document.querySelector('#new_case_status option[value="Closed"]');
    if (closedOption) closedOption.disabled = !canCloseCase(state.currentUser.role);

    try {
      const cases = await listAllCasesLite();
      state.statusModal.allCasesLite = cases;
      renderStatusCaseList(cases);
    } catch (err) {
      console.error("โหลดข้อมูลคดีเข้าตัวเลือกค้นหาล้มเหลว:", err);
    }
  } else {
    modal.classList.add("hidden");
    dropdownList.classList.add("hidden");
    document.getElementById("statusForm").reset();
  }
}

function renderStatusCaseList(list) {
  const dropdownList = document.getElementById("statusCaseDropdownList");
  if (list.length === 0) {
    dropdownList.innerHTML = '<div class="p-3 text-center text-red-400 text-xs">❌ ไม่พบคดีความที่ตรงกับคำค้นหา</div>';
    return;
  }

  dropdownList.innerHTML = list
    .map((c, index) => {
      const meta = getStatusMeta(c.case_status);
      return `
        <div data-status-pick-index="${index}"
             class="px-4 py-3 hover:bg-blue-50 hover:text-blue-700 cursor-pointer border-b border-slate-100 flex flex-col gap-0.5 text-slate-700 font-medium transition-colors">
          <div class="flex justify-between items-center w-full">
            <div>
              <span class="text-blue-600 font-bold">ดำ: ${escapeHtml(c.black_number)}</span>
              <span class="text-xs text-slate-400 ml-1.5 font-normal">(${escapeHtml(c.court_name)})</span>
            </div>
            <span class="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-500 font-normal">${escapeHtml(meta.label)}</span>
          </div>
          <div class="text-[11px] text-slate-500 font-normal truncate">
            👤 โจทก์: ${escapeHtml(c.plaintiff_name || "ไม่ระบุ")} v จำเลย: ${escapeHtml(c.defendant_name || "ไม่ระบุ")}
          </div>
          ${c.charge || c.description ? `<div class="text-[11px] text-slate-400 font-normal italic truncate">💼 ข้อหา: ${escapeHtml(c.charge || c.description)}</div>` : ""}
        </div>`;
    })
    .join("");

  // event delegation แทน onclick แบบเดิมที่ต่อสตริง black/court เข้าไปใน attribute
  Array.from(dropdownList.children).forEach((el) => {
    el.addEventListener("click", () => {
      const c = list[Number(el.dataset.statusPickIndex)];
      selectCaseForStatusUpdate(c);
    });
  });
}

export function filterStatusCaseDropdown() {
  const searchVal = getFormValue("status_case_search").toLowerCase();
  document.getElementById("statusCaseDropdownList").classList.remove("hidden");

  const filtered = state.statusModal.allCasesLite.filter((c) => {
    const meta = getStatusMeta(c.case_status);
    return (
      (c.black_number && c.black_number.toLowerCase().includes(searchVal)) ||
      (c.court_name && c.court_name.toLowerCase().includes(searchVal)) ||
      (c.plaintiff_name && c.plaintiff_name.toLowerCase().includes(searchVal)) ||
      (c.defendant_name && c.defendant_name.toLowerCase().includes(searchVal)) ||
      (c.charge && c.charge.toLowerCase().includes(searchVal)) ||
      (c.description && c.description.toLowerCase().includes(searchVal)) ||
      meta.searchTerms.includes(searchVal)
    );
  });
  renderStatusCaseList(filtered);
}

function selectCaseForStatusUpdate(c) {
  document.getElementById("status_case_id").value = c.case_id;
  document.getElementById("status_case_search").value = `คดีดำ: ${c.black_number} (${c.court_name})`;
  document.getElementById("new_case_status").value = c.case_status;
  document.getElementById("statusCaseDropdownList").classList.add("hidden");
}

export async function handleUpdateCaseStatus(e) {
  e.preventDefault();
  const caseId = getFormValue("status_case_id");
  const newStatus = getFormValue("new_case_status");

  if (!caseId) {
    showToast("⚠️ โปรดพิมพ์ค้นหาและคลิกเลือกคดีที่ต้องการอัปเดตสถานะก่อนครับ", "error");
    return;
  }

  try {
    await updateCaseStatus(caseId, newStatus);
    showToast("🔄 ปรับปรุงและอัปเดตสถานะคดีความสำเร็จเรียบร้อยครับ!");
    toggleStatusModal(false);
    await Promise.all([refreshCasesTable(), renderMetrics()]);
  } catch (err) {
    showToast("❌ เกิดข้อผิดพลาดในการปรับสถานะ: " + err.message, "error");
  }
}

// -------------------------------------------------------------
// Modal: ลงบันทึกวันนัดหมายเพิ่ม (สำหรับคดีเดิม)
// -------------------------------------------------------------
export async function toggleScheduleModal(show) {
  const modal = document.getElementById("scheduleModal");
  if (show) {
    modal.classList.remove("hidden");
    await loadAllCasesToDropdown();
  } else {
    modal.classList.add("hidden");
    document.getElementById("scheduleForm").reset();
  }
}

async function loadAllCasesToDropdown(preloadedCases = null) {
  const select = document.getElementById("schedule_case_id");
  try {
    const cases = preloadedCases || (await listAllCasesLite());
    if (cases.length === 0) {
      select.innerHTML = '<option value="">❌ ไม่พบคดีความที่ตรงกับเงื่อนไขนัดหมาย</option>';
      return;
    }
    select.innerHTML = cases
      .map((c) => `<option value="${escapeHtml(c.case_id)}">ดำ: ${escapeHtml(c.black_number)} (${escapeHtml(c.court_name)})</option>`)
      .join("");
  } catch (err) {
    console.error("โหลดรายชื่อคดีเข้า dropdown ล้มเหลว:", err.message);
  }
}

export async function filterCasesForScheduleByToday() {
  try {
    const caseIds = await findCaseIdsWithScheduleToday();
    await loadFilteredCaseOptions(caseIds);
  } catch (err) {
    console.error("กรองนัดวันนี้ผิดพลาด:", err.message);
  }
}

export async function filterCasesForScheduleByType() {
  const keyword = getFormValue("filterByScheduleType");
  if (keyword === "") return;
  try {
    const caseIds = await findCaseIdsByScheduleTypeKeyword(keyword);
    await loadFilteredCaseOptions(caseIds);
  } catch (err) {
    console.error("กรองตามประเภทนัดผิดพลาด:", err.message);
  }
}

async function loadFilteredCaseOptions(caseIds) {
  const select = document.getElementById("schedule_case_id");
  if (caseIds.length === 0) {
    select.innerHTML = '<option value="">❌ ไม่พบคดีความที่ตรงกับเงื่อนไขนัดหมาย</option>';
    return;
  }
  const allCases = await listAllCasesLite();
  const filtered = allCases.filter((c) => caseIds.includes(c.case_id));
  await loadAllCasesToDropdown(filtered);
}

export async function handleCreateAdditionalSchedule(e) {
  e.preventDefault();
  const caseId = getFormValue("schedule_case_id");
  const eventDate = getFormValue("add_event_date");
  const eventType = getFormValue("add_event_type");
  const notes = getFormValue("add_event_notes") || null;

  if (!caseId) {
    showToast("โปรดเลือกคดีความก่อนทำการบันทึก", "error");
    return;
  }

  try {
    await createSchedule({
      caseId,
      eventDateIso: new Date(eventDate).toISOString(),
      eventType,
      notes,
      organizationId: state.currentUser.organizationId,
    });
    showToast("🎉 บันทึกวันนัดหมายครั้งต่อไปเรียบร้อยแล้ว!");
    toggleScheduleModal(false);
    await renderUpcomingSchedules();
  } catch (err) {
    showToast("❌ เกิดข้อผิดพลาดในการลงนัดเพิ่ม: " + err.message, "error");
  }
}

// -------------------------------------------------------------
// Modal: รายละเอียดคดีเชิงลึก (view-only) + รายชื่อคู่ความประจำคดี
// -------------------------------------------------------------
export function toggleViewModal(show) {
  const modal = document.getElementById("viewDetailsModal");
  if (show) modal.classList.remove("hidden");
  else modal.classList.add("hidden");
}

/** เปิดหน้ารายละเอียดเชิงลึกจากรหัสคดี (ใช้กับลิงก์ในปฏิทิน) */
export async function openViewModalByCaseId(caseId) {
  await openViewModal({ case_id: caseId });
}

export async function openViewModal(listRow) {
  // ดึงข้อมูลคดีเต็ม (รวมข้อหาและคำพิพากษา 3 ชั้นศาล) ทุกครั้งที่เปิดดู
  let caseRow;
  try {
    caseRow = await getCaseById(listRow.case_id);
  } catch (err) {
    showToast("❌ เปิดรายละเอียดคดีไม่สำเร็จ: " + err.message, "error");
    return;
  }
  document.getElementById("view_title_id").innerText = "📊 รายละเอียดเชิงลึกคดี: " + caseRow.case_id;
  document.getElementById("view_title_court").innerText = "🏛️ สังกัดศาล: " + caseRow.court_name;
  document.getElementById("view_black_num").innerText = caseRow.black_number;
  document.getElementById("view_red_num").innerText = caseRow.red_number || "—";
  document.getElementById("view_plaintiff").innerText = caseRow.plaintiff_name || "ไม่ระบุ";
  document.getElementById("view_defendant").innerText = caseRow.defendant_name || "ไม่ระบุ";
  document.getElementById("view_client_role").innerText = caseRow.client_role || "ไม่ระบุ";
  const EMPTY = "— ยังไม่มีข้อมูล —";
  document.getElementById("view_charge").innerText = caseRow.charge || "— ไม่ได้ระบุข้อหา —";
  document.getElementById("view_desc").innerText = caseRow.description || "ไม่มีรายละเอียดเพิ่มเติม";
  document.getElementById("view_judgment_first").innerText = caseRow.judgment_first_instance || EMPTY;
  document.getElementById("view_judgment_appeal").innerText = caseRow.judgment_appeal || EMPTY;
  document.getElementById("view_judgment_supreme").innerText = caseRow.judgment_supreme || EMPTY;
  document.getElementById("view_case_id_hidden").value = caseRow.case_id;

  state.viewingCaseId = caseRow.case_id;
  toggleViewModal(true);
  await Promise.all([
    renderCaseParticipants(caseRow.case_id),
    renderCaseActivityLog(caseRow.case_id),
    renderCaseDocuments(caseRow.case_id),
  ]);
}

const ACTION_LABELS = {
  created: "สร้างคดีความ",
  status_changed: "เปลี่ยนสถานะคดี",
  updated: "แก้ไขข้อมูลคดี",
};

/** ประวัติการแก้ไข (audit trail) — อ่านจาก case_activity_log ที่ trigger ในฐานข้อมูลเติมให้อัตโนมัติ */
async function renderCaseActivityLog(caseId) {
  const container = document.getElementById("caseActivityLogList");
  if (!container) return;
  container.innerHTML = `<p class="text-xs text-slate-400 py-2">⏳ กำลังโหลดประวัติ...</p>`;

  try {
    const entries = await listActivityForCase(caseId);
    if (entries.length === 0) {
      container.innerHTML = `<p class="text-xs text-slate-400 py-2">ยังไม่มีประวัติการแก้ไข</p>`;
      return;
    }
    container.innerHTML = entries
      .map((e) => {
        const { date, time } = formatDateTimeTH(e.changed_at);
        const who = escapeHtml(e.profiles?.full_name || "ไม่ทราบผู้แก้ไข");
        const label = ACTION_LABELS[e.action] || e.action;
        const statusChange =
          e.action === "status_changed"
            ? ` (${escapeHtml(getStatusMeta(e.old_status).label)} → ${escapeHtml(getStatusMeta(e.new_status).label)})`
            : "";
        return `
          <div class="text-xs text-slate-600 border-b border-slate-100 py-1.5 last:border-0">
            <span class="font-mono text-slate-400">${date} ${time}</span>
            — <b>${who}</b> ${escapeHtml(label)}${statusChange}
          </div>`;
      })
      .join("");
  } catch (err) {
    console.error("โหลดประวัติการแก้ไขไม่สำเร็จ:", err);
    container.innerHTML = `<p class="text-xs text-red-500 py-2">❌ โหลดประวัติล้มเหลว</p>`;
  }
}

async function renderCaseParticipants(caseId) {
  const tbody = document.getElementById("caseParticipantsTableBody");
  if (!tbody) return;
  tbody.innerHTML = `<tr><td colspan="3" class="text-center py-3 text-slate-400">⏳ กำลังโหลดรายชื่อคู่ความ...</td></tr>`;

  try {
    const participants = await listContactsByCase(caseId);
    if (participants.length === 0) {
      tbody.innerHTML = `<tr><td colspan="3" class="text-center py-3 text-slate-400">👥 ยังไม่มีรายชื่อคู่ความผูกกับคดีนี้</td></tr>`;
      return;
    }
    tbody.innerHTML = participants
      .map((p) => {
        const roleMeta = getContactRoleMeta(p.role);
        return `
          <tr class="border-b border-slate-200 bg-white hover:bg-slate-50">
            <td class="px-4 py-2.5 font-semibold text-slate-800">${escapeHtml(p.full_name)}</td>
            <td class="px-4 py-2.5"><span class="px-1.5 py-0.5 text-[11px] font-medium rounded ${roleMeta.badgeClass}">${escapeHtml(roleMeta.label)}</span></td>
            <td class="px-4 py-2.5 text-slate-500">
              <div class="font-mono text-[11px]">${p.citizen_id ? "บัตร: " + escapeHtml(p.citizen_id) : ""}</div>
              <div class="text-slate-600">${escapeHtml(p.contact_info || "—")}</div>
            </td>
          </tr>`;
      })
      .join("");
  } catch (err) {
    console.error("โหลดรายชื่อคู่ความประจำคดีไม่สำเร็จ:", err);
    tbody.innerHTML = `<tr><td colspan="3" class="text-center py-3 text-red-500">❌ ดึงข้อมูลล้มเหลว</td></tr>`;
  }
}

export function handleOpenContactModalFromCase() {
  const caseId = document.getElementById("view_case_id_hidden").value || state.viewingCaseId;
  if (!caseId) {
    showToast("⚠️ ไม่พบรหัสคดีความในระบบ โปรดลองปิดหน้าต่างรายละเอียดคดีแล้วเปิดใหม่อีกครั้ง", "error");
    return;
  }
  onContactAddRequested(caseId);
}

/** เรียกซ้ำหลังเพิ่มคู่ความสำเร็จ เพื่อรีเฟรชตารางเล็กในหน้าต่างรายละเอียดคดีที่เปิดอยู่ */
export async function refreshCaseParticipantsIfOpen(caseId) {
  if (state.viewingCaseId === caseId) {
    await renderCaseParticipants(caseId);
  }
}

// -------------------------------------------------------------
// ไฟล์แนบคดี (Supabase Storage — bucket private, ต้องใช้ signed URL เสมอ)
// -------------------------------------------------------------
function formatFileSize(bytes) {
  if (!bytes) return "";
  const kb = bytes / 1024;
  return kb < 1024 ? `${kb.toFixed(0)} KB` : `${(kb / 1024).toFixed(1)} MB`;
}

async function renderCaseDocuments(caseId) {
  const container = document.getElementById("caseDocumentsList");
  if (!container) return;
  container.innerHTML = `<p class="text-xs text-slate-400 py-2">⏳ กำลังโหลดไฟล์แนบ...</p>`;

  try {
    const docs = await listCaseDocuments(caseId);
    if (docs.length === 0) {
      container.innerHTML = `<p class="text-xs text-slate-400 py-2">ยังไม่มีไฟล์แนบสำหรับคดีนี้</p>`;
      return;
    }
    container.innerHTML = docs
      .map(
        (d) => `
          <div class="flex items-center justify-between px-3 py-2 border-b border-slate-100 text-sm last:border-0">
            <div class="min-w-0">
              <button type="button" data-download-doc="${d.file_path}" class="text-blue-600 hover:underline font-medium truncate block max-w-[220px] text-left">
                📎 ${escapeHtml(d.file_name)}
              </button>
              <span class="text-[11px] text-slate-400">${formatFileSize(d.file_size)} · โดย ${escapeHtml(d.profiles?.full_name || "ไม่ทราบ")}</span>
            </div>
            <button type="button" data-delete-doc="${d.document_id}" data-delete-doc-path="${d.file_path}" class="text-xs text-red-500 hover:text-red-700 font-medium shrink-0">ลบ</button>
          </div>`
      )
      .join("");
  } catch (err) {
    console.error("โหลดไฟล์แนบไม่สำเร็จ:", err);
    container.innerHTML = `<p class="text-xs text-red-500 py-2">❌ โหลดไฟล์แนบล้มเหลว</p>`;
  }
}

export async function handleUploadCaseDocument(e) {
  const file = e.target.files[0];
  e.target.value = ""; // เคลียร์ input ให้เลือกไฟล์เดิมซ้ำได้อีกครั้งถ้าต้องการ
  if (!file) return;

  const caseId = document.getElementById("view_case_id_hidden").value || state.viewingCaseId;
  if (!caseId) return;

  try {
    await uploadCaseDocument({
      file,
      caseId,
      organizationId: state.currentUser.organizationId,
      uploadedBy: state.currentUser.userId,
    });
    showToast("📎 อัปโหลดไฟล์แนบเรียบร้อย");
    await renderCaseDocuments(caseId);
  } catch (err) {
    showToast("❌ อัปโหลดไฟล์ไม่สำเร็จ: " + err.message, "error");
  }
}

/** เรียกครั้งเดียวตอน bootstrap เพื่อผูก event ปุ่มดาวน์โหลด/ลบไฟล์แนบ (delegation) */
export function initCaseDocumentsList() {
  document.getElementById("caseDocumentsList").addEventListener("click", async (e) => {
    const downloadBtn = e.target.closest("button[data-download-doc]");
    if (downloadBtn) {
      try {
        const url = await getSignedDownloadUrl(downloadBtn.dataset.downloadDoc);
        window.open(url, "_blank", "noopener,noreferrer");
      } catch (err) {
        showToast("❌ เปิดไฟล์ไม่สำเร็จ: " + err.message, "error");
      }
      return;
    }

    const deleteBtn = e.target.closest("button[data-delete-doc]");
    if (deleteBtn) {
      if (!confirm("ลบไฟล์แนบนี้ใช่หรือไม่? การลบไม่สามารถกู้คืนได้")) return;
      try {
        await deleteCaseDocument(deleteBtn.dataset.deleteDoc, deleteBtn.dataset.deleteDocPath);
        showToast("🗑️ ลบไฟล์แนบแล้ว");
        const caseId = document.getElementById("view_case_id_hidden").value || state.viewingCaseId;
        if (caseId) await renderCaseDocuments(caseId);
      } catch (err) {
        showToast("❌ ลบไฟล์ไม่สำเร็จ: " + err.message, "error");
      }
    }
  });
}
