import { Suspense } from "react";
import { LoginCard } from "@/components/auth/login-card";

export const metadata = { title: "Kirish" };

export default function LoginPage() {
  return (
    <Suspense>
      <LoginCard />
    </Suspense>
  );
}
