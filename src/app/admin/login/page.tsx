import { redirect } from "next/navigation";
import { INVALID_LINK_MESSAGE, SIGN_IN_LINK_ERROR_PARAM } from "@/lib/auth-messages";
import { getAdminSession } from "@/lib/session";
import { LoginForms } from "./login-forms";

interface AdminLoginPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function AdminLoginPage({ searchParams }: AdminLoginPageProps) {
  const session = await getAdminSession();
  if (session) redirect("/admin");

  const params = await searchParams;
  const errorParam = Array.isArray(params.error) ? params.error[0] : params.error;
  const linkError = errorParam === SIGN_IN_LINK_ERROR_PARAM ? INVALID_LINK_MESSAGE : null;

  return (
    <main className="mx-auto max-w-md p-8">
      <h1 className="text-2xl font-semibold">Admin sign in</h1>
      <div className="mt-6">
        <LoginForms linkError={linkError} />
      </div>
    </main>
  );
}
