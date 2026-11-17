import { AuthForm } from "@/features/auth/auth-form";
import { redirect } from "next/navigation";
export default function RegisterPage() {
  if (process.env.NODE_ENV === "production") redirect("/login");
  return <AuthForm mode="register" />;
}
