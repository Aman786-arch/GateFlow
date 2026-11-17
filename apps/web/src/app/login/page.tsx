import { AuthForm } from "@/features/auth/auth-form";
export const dynamic = "force-dynamic";
export default function LoginPage() {
  const enabled = process.env.REGISTRATION_ENABLED === "true" || (process.env.REGISTRATION_ENABLED === undefined && process.env.NODE_ENV === "development");
  return <AuthForm mode="login" registrationEnabled={enabled} />;
}
