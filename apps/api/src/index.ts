import { MENU_SEND_TIME, REMINDER_TIME, tashkentTime, tashkentToday } from "@toshbekov/shared";
import { buildApp } from "./app";
import { checkBackupFreshness } from "./modules/backup/routes";
import { sendTomorrowMenuIfDue } from "./modules/kitchen/routes";
import { runPaymentReminders } from "./modules/payment-flow/routes";
import { runScheduledReports } from "./modules/reports/schedule";

const app = await buildApp();
const port = Number(process.env.PORT ?? 4000);
await app.listen({ port, host: "0.0.0.0" });

/**
 * Rejali ishlar (har daqiqa): ertangi menyuni ota-onalarga yuborish (MENU_SEND_TIME dan keyin,
 * kunda bir marta — yuborilgani menyu yozuvida belgilanadi), hisobotlar, to'lov eslatmalari.
 */
// To'lov eslatmalari: kuniga bir marta REMINDER_TIME dan keyin (qayta ishga tushsa ham
// takrorlanmaydi — har eslatma bazada bir marta belgilanadi)
let remindersDay = "";
setInterval(() => {
  const today = tashkentToday();
  if (remindersDay !== today && tashkentTime() >= REMINDER_TIME) {
    remindersDay = today;
    runPaymentReminders().catch(() => {
      remindersDay = "";
      app.log.warn("to'lov eslatmalari yuborilmadi");
    });
  }
  if (tashkentTime() >= MENU_SEND_TIME)
    sendTomorrowMenuIfDue().catch(() => app.log.warn("menyu rejali yuborilmadi"));
  runScheduledReports().catch(() => app.log.warn("rejali hisobot tuzilmadi"));
}, 60_000);

// Zaxira kuzatuvchisi: har soat — 36 soatdan beri muvaffaqiyatli zaxira bo'lmasa direktorga ogohlantirish
setInterval(() => {
  checkBackupFreshness().catch(() => app.log.warn("zaxira kuzatuvchisi ishlamadi"));
}, 3_600_000);
