import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth/session";
import { GrainMark } from "@/components/Icons";
import { LoginForm } from "@/components/LoginForm";

export const metadata = { title: "Log ind – Guldkorn" };

export default async function LoginPage() {
  if (await getSessionUser()) redirect("/");
  return (
    <main className="login">
      <div className="login-mark">
        <GrainMark />
        <h1>Guldkorn</h1>
        <p>Familiens små og store citater</p>
      </div>
      <LoginForm />
    </main>
  );
}
