import { MENU_SEND_TIME, tashkentTime } from "@toshbekov/shared";
import { buildApp } from "./app";
import { sendTomorrowMenuIfDue } from "./modules/kitchen/routes";
import { runScheduledReports } from "./modules/reports/schedule";

const app = await buildApp();
const port = Number(process.env.PORT ?? 4000);
await app.listen({ port, host: "0.0.0.0" });

/**
 * Rejali ishlar (har daqiqa): ertangi menyuni ota-onalarga yuborish (MENU_SEND_TIME dan keyin,
 * kunda bir marta — yuborilgani menyu yozuvida belgilanadi).
 */
setInterval(() => {
  if (tashkentTime() >= MENU_SEND_TIME)
    sendTomorrowMenuIfDue().catch(() => app.log.warn("menyu rejali yuborilmadi"));
  runScheduledReports().catch(() => app.log.warn("rejali hisobot tuzilmadi"));
}, 60_000);
