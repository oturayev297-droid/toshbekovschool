import { MENU_SEND_TIME, tashkentTime } from "@toshbekov/shared";
import { buildApp } from "./app";
import { sendTomorrowMenuIfDue } from "./modules/kitchen/routes";

const app = await buildApp();
const port = Number(process.env.PORT ?? 4000);
await app.listen({ port, host: "0.0.0.0" });

/**
 * Rejali ishlar (har daqiqa): ertangi menyuni ota-onalarga yuborish (MENU_SEND_TIME dan keyin,
 * kunda bir marta — yuborilgani menyu yozuvida belgilanadi).
 */
setInterval(() => {
  if (tashkentTime() < MENU_SEND_TIME) return;
  sendTomorrowMenuIfDue().catch(() => app.log.warn("menyu rejali yuborilmadi"));
}, 60_000);
