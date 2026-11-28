"use client";

import { type ComponentProps, useEffect, useState } from "react";
import { Tabs } from "./tabs";

/** Tablar + URL hash (#shablonlar): boshqa sahifadan to'g'ridan-to'g'ri kerakli tabga havola berish uchun */
export function HashTabs({
  defaultValue,
  ...props
}: ComponentProps<typeof Tabs> & { defaultValue: string }) {
  const [value, setValue] = useState(defaultValue);
  useEffect(() => {
    const read = () => {
      const h = window.location.hash.slice(1);
      if (h) setValue(h);
    };
    read();
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, []);
  return (
    <Tabs
      {...props}
      value={value}
      onValueChange={(v) => {
        setValue(v);
        window.history.replaceState(null, "", `#${v}`);
      }}
    />
  );
}
