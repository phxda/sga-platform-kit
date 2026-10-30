import { Suspense } from "react";
import type { Metadata } from "next";
import { AuthShell, PageLoading } from "@/components/auth/auth-shell";
import { SignInForm } from "@/components/auth/sign-in-form";
import {
  DEACTIVATED_MESSAGE,
  SIGN_IN_LINK_FAILED_MESSAGE,
} from "@/lib/auth-messages";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Sign in · SGA Platform" };

const NOTICES: Record<string, string> = {
  link: SIGN_IN_LINK_FAILED_MESSAGE,
  deactivated: DEACTIVATED_MESSAGE,
};

async function logoSrc(): Promise<string | null> {
  const supabase = await createClient();
  const { data } = await supabase.rpc("public_branding");
  return data
    ? `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/branding/${data}`
    : null;
}

async function SignInPageContent({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const { error } = await searchParams;
  const notice = error ? NOTICES[error] : undefined;
  return (
    <AuthShell title="Sign in" logoSrc={await logoSrc()}>
      <p className="text-body text-ink-muted">
        The SGA Platform is invite only. Enter the email your invitation was
        sent to and we&apos;ll email you a sign-in link.
      </p>
      {notice && (
        <p role="alert" className="text-table text-ink-danger">
          {notice}
        </p>
      )}
      <SignInForm />
    </AuthShell>
  );
}

export default function SignInPage(props: {
  searchParams: Promise<{ error?: string }>;
}) {
  return (
    <Suspense fallback={<PageLoading />}>
      <SignInPageContent searchParams={props.searchParams} />
    </Suspense>
  );
}
