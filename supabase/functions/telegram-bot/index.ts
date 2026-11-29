// Edge Function: Telegram bot (webhook) — เชื่อมบัญชี และตอบคำถามนัดหมาย
// ความปลอดภัย: (1) ตรวจ secret token ของ webhook (2) ตอบเฉพาะผู้ที่เชื่อมบัญชีแล้ว
// (3) ทุก query กรอง organization_id ของผู้ถามเอง (service role ข้าม RLS จึงต้องกรองเอง)
import { fetchOwnerNames, fetchSchedules, serviceClient } from "../_shared/db.ts";
import { bkkDateString, bkkDayStart } from "../_shared/dates.ts";
import { buildListMessages, escapeHtml } from "../_shared/format.ts";
import { HELP_TEXT, parseMessage, rangeFor, type Intent } from "../_shared/bot.ts";
import { sendAll, sendMessage } from "../_shared/telegram.ts";
import type { SupabaseClient } from "npm:@supabase/supabase-js@2";

const MAX_EVENTS = 40;
const ADMIN_LIKE = ["admin", "secretary", "partner"];

interface Member {
  userId: string;
  organizationId: string;
  role: string;
  fullName: string;
}

// deno-lint-ignore no-explicit-any
type TgMessage = any;

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("ok");

  const expected = Deno.env.get("TELEGRAM_WEBHOOK_SECRET");
  if (!expected || req.headers.get("x-telegram-bot-api-secret-token") !== expected) {
    return new Response("forbidden", { status: 403 });
  }

  try {
    const update = await req.json();
    if (update?.message?.text) await handleMessage(update.message);
  } catch (err) {
    // ตอบ 200 เสมอ ไม่งั้น Telegram จะส่งอัปเดตเดิมซ้ำไม่หยุด
    console.error("telegram-bot error:", err);
  }
  return new Response("ok");
});

async function handleMessage(msg: TgMessage) {
  const token = Deno.env.get("TELEGRAM_BOT_TOKEN")!;
  const chatId: number = msg.chat.id;
  const from = msg.from;
  if (!from || from.is_bot) return;

  const isPrivate = msg.chat.type === "private";
  const reply = (text: string) => sendMessage(token, chatId, text);
  const { intent, args } = parseMessage(msg.text);
  const sb = serviceClient();

  if (intent === "help") return void (await reply(HELP_TEXT));

  if (intent === "link") {
    if (!isPrivate) return void (await reply("🔒 กรุณาส่งคำสั่ง /link ในแชตส่วนตัวกับบอต (ไม่ใช่ในกลุ่ม)"));
    if (!args) return void (await reply("ส่งรหัสต่อท้ายด้วย เช่น <code>/link ABCD1234</code>\nสร้างรหัสได้ที่หน้าเว็บ → ข้อมูลส่วนตัว → เชื่อม Telegram"));
    const { data, error } = await sb.rpc("consume_telegram_link_code", {
      p_code: args,
      p_telegram_user_id: from.id,
      p_username: from.username ?? null,
    });
    if (error) return void (await reply("❌ " + escapeHtml(error.message)));
    const row = Array.isArray(data) ? data[0] : data;
    return void (await reply(`✅ เชื่อมบัญชีสำเร็จ: <b>${escapeHtml(row?.out_full_name ?? "")}</b>\nพิมพ์ /help เพื่อดูคำสั่งทั้งหมด`));
  }

  if (intent === null) {
    // ข้อความที่ไม่เข้าใจ: ตอบเฉพาะแชตส่วนตัว (ในกลุ่มไม่ตอบเพื่อไม่รบกวนการคุยปกติ)
    if (isPrivate) await reply("ไม่แน่ใจว่าต้องการอะไร ลองพิมพ์ เช่น \"วันนี้\" \"สัปดาห์หน้า\" \"เดือนนี้\" หรือ /help");
    return;
  }

  // ตั้งแต่ตรงนี้ต้องเป็นผู้ใช้ที่เชื่อมบัญชีแล้ว
  const member = await findMember(sb, from.id);
  if (!member) {
    return void (await reply("🔒 ยังไม่ได้เชื่อมบัญชี — สร้างรหัสที่หน้าเว็บ (ข้อมูลส่วนตัว → เชื่อม Telegram) แล้วส่ง /link รหัส ในแชตส่วนตัวกับบอต"));
  }

  if (intent === "unlink") {
    if (!isPrivate) return void (await reply("กรุณาส่งคำสั่ง /unlink ในแชตส่วนตัวกับบอต"));
    await sb.from("telegram_links").delete().eq("user_id", member.userId);
    return void (await reply("✅ ยกเลิกการเชื่อมบัญชีแล้ว จะไม่ได้รับแจ้งเตือนส่วนตัวอีก"));
  }

  if (intent === "setgroup") {
    if (isPrivate) return void (await reply("คำสั่งนี้ใช้ในกลุ่ม: เพิ่มบอตเข้ากลุ่มสำนักงาน แล้วส่ง /setgroup ในกลุ่มนั้น"));
    if (!ADMIN_LIKE.includes(member.role)) return void (await reply("⛔ เฉพาะผู้ดูแลระบบ/ผู้ช่วยผู้ดูแลระบบ/หุ้นส่วนเท่านั้นที่ตั้งกลุ่มแจ้งเตือนได้"));
    const { error } = await sb.from("organizations").update({ telegram_group_chat_id: chatId }).eq("organization_id", member.organizationId);
    if (error) return void (await reply("❌ ตั้งกลุ่มไม่สำเร็จ: " + escapeHtml(error.message)));
    return void (await reply("✅ ตั้งกลุ่มนี้เป็นกลุ่มรับแจ้งเตือนนัดหมายของสำนักงานแล้ว (ล่วงหน้า 15 วัน, 7 วัน และในวันนัด)"));
  }

  await answerScheduleQuery(sb, member, intent, args, (texts) => sendAll(token, chatId, texts));
}

async function findMember(sb: SupabaseClient, telegramUserId: number): Promise<Member | null> {
  const { data: link } = await sb.from("telegram_links").select("user_id").eq("telegram_user_id", telegramUserId).maybeSingle();
  if (!link) return null;
  const { data: p } = await sb.from("profiles").select("user_id, organization_id, role, full_name").eq("user_id", link.user_id).maybeSingle();
  if (!p || !p.organization_id || p.role === "pending") return null;
  return { userId: p.user_id, organizationId: p.organization_id, role: p.role, fullName: p.full_name };
}

async function answerScheduleQuery(
  sb: SupabaseClient,
  m: Member,
  intent: Intent,
  args: string,
  send: (texts: string[]) => Promise<unknown>,
) {
  const todayStr = bkkDateString(new Date());
  const todayIso = bkkDayStart(todayStr).toISOString();

  let title: string;
  let events;
  let emptyText: string | undefined;

  if (intent === "next") {
    title = "นัดหมายถัดไป";
    events = await fetchSchedules(sb, { orgId: m.organizationId, fromIso: todayIso, limit: 5 });
  } else if (intent === "case") {
    const term = args.replace(/[%,()*]/g, "").trim();
    if (!term) return void (await send(["ระบุเลขคดีด้วย เช่น <code>/case ผบ.552/2569</code>"]));
    const { data: cases, error } = await sb
      .from("cases")
      .select("case_id, black_number")
      .eq("organization_id", m.organizationId)
      .or(`black_number.ilike.%${term}%,red_number.ilike.%${term}%`)
      .limit(5);
    if (error) throw new Error(error.message);
    if (!cases || cases.length === 0) return void (await send([`ไม่พบคดีที่ตรงกับ "${escapeHtml(term)}"`]));
    title = `นัดหมายของคดี "${term}"` + (cases.length > 1 ? ` (พบ ${cases.length} คดี)` : "");
    emptyText = "คดีนี้ไม่มีนัดหมายตั้งแต่วันนี้เป็นต้นไป";
    events = await fetchSchedules(sb, { orgId: m.organizationId, fromIso: todayIso, caseIds: cases.map((c) => c.case_id), limit: MAX_EVENTS + 1 });
  } else {
    const range = rangeFor(intent, todayStr);
    if (!range) return;
    title = range.title;
    events = await fetchSchedules(sb, {
      orgId: m.organizationId,
      fromIso: bkkDayStart(range.fromStr).toISOString(),
      toIso: bkkDayStart(range.toStr).toISOString(),
      assignedTo: intent === "mine" ? m.userId : undefined,
      limit: MAX_EVENTS + 1,
    });
  }

  const omitted = Math.max(0, events.length - MAX_EVENTS);
  const shown = events.slice(0, MAX_EVENTS);
  const ownerNames = await fetchOwnerNames(sb, shown.map((e) => e.assigned_lawyer_id ?? ""));
  await send(buildListMessages(title, shown, todayStr, { showOwner: true, ownerNames, omitted, emptyText }));
}
