"use client";

import { useEffect } from "react";
import { t } from "@/i18n";

type Field = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;

/** Brauzerning standart forma xabari o'rniga o'zbekcha matn (brauzer tili qanday bo'lmasin) */
export function uzValidationMessage(el: Field): string {
  const v = t.validation;
  const s = el.validity;
  if (s.valueMissing) return el instanceof HTMLSelectElement ? v.selectRequired : v.required;
  if (s.typeMismatch) return el.type === "email" ? v.email : v.invalid;
  if (s.badInput) return v.number;
  if (s.rangeUnderflow) return v.min((el as HTMLInputElement).min);
  if (s.rangeOverflow) return v.max((el as HTMLInputElement).max);
  if (s.tooShort) return v.minLength((el as HTMLInputElement).minLength);
  if (s.tooLong) return v.maxLength((el as HTMLInputElement).maxLength);
  if (s.stepMismatch) return v.step;
  if (s.patternMismatch) return el.title || v.invalid;
  return "";
}

/**
 * Butun ilova uchun bitta joyda: `required`, `type="email"`, `min` kabi HTML cheklovlari buzilganda
 * chiqadigan brauzer pufakchasi o'zbekcha bo'ladi. Foydalanuvchi qiymatni o'zgartirganda xabar
 * tozalanadi (aks holda maydon "noto'g'ri" holatida qolib ketadi).
 */
export function UzValidation() {
  useEffect(() => {
    const isField = (x: EventTarget | null): x is Field =>
      x instanceof HTMLInputElement ||
      x instanceof HTMLSelectElement ||
      x instanceof HTMLTextAreaElement;
    const onInvalid = (e: Event) => {
      const el = e.target;
      if (!isField(el)) return;
      el.setCustomValidity("");
      const msg = uzValidationMessage(el);
      if (msg) el.setCustomValidity(msg);
    };
    const onChange = (e: Event) => {
      if (isField(e.target)) e.target.setCustomValidity("");
    };
    document.addEventListener("invalid", onInvalid, true);
    document.addEventListener("input", onChange, true);
    document.addEventListener("change", onChange, true);
    return () => {
      document.removeEventListener("invalid", onInvalid, true);
      document.removeEventListener("input", onChange, true);
      document.removeEventListener("change", onChange, true);
    };
  }, []);
  return null;
}
