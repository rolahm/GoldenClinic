import { setRequestLocale } from "next-intl/server";
import { redirect } from "@/i18n/navigation";
import { clerkConfigured } from "@/lib/auth";

export const instant = false;

export default async function SignUpPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  if (!clerkConfigured()) {
    redirect({ href: "/sign-in", locale });
  }
  const { SignUp } = await import("@clerk/nextjs");
  return (
    <main className="grid min-h-screen place-items-center p-6">
      <SignUp routing="hash" />
    </main>
  );
}
