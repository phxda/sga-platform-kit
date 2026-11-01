"use client";

import { useRef, useState, useTransition, type FormEvent } from "react";
import {
  buttonClass,
  secondaryButtonClass,
} from "@/components/auth/auth-shell";
import { Logo } from "@/components/ui/logo";
import { Notice, noticeFor, type NoticeState } from "./notice";
import { removeLogo, uploadLogo } from "@/server/actions/settings";

export function BrandingForm({ logoSrc }: { logoSrc: string | null }) {
  const [pending, start] = useTransition();
  const [notice, setNotice] = useState<NoticeState>(null);
  const input = useRef<HTMLInputElement>(null);

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    start(async () => {
      const result = await uploadLogo(data);
      setNotice(
        noticeFor(result, "Logo uploaded. It now shows across the platform."),
      );
      if (result.ok) form.reset();
    });
  }

  return (
    <div className="flex max-w-2xl flex-col gap-5">
      <Notice notice={notice} />
      <div className="flex items-center gap-4">
        <Logo src={logoSrc} size={72} />
        <p className="text-table text-ink-muted">
          {logoSrc
            ? "The current logo. It shows in the sidebar, on the sign-in page, in emails and in PDF exports."
            : "No logo uploaded yet, so the SGA LOGO placeholder shows."}
        </p>
      </div>
      <form onSubmit={onSubmit} className="flex flex-col gap-3">
        <label htmlFor="logo-file" className="text-table font-semibold">
          Upload a logo (PNG, JPEG or WebP, up to 2 MB)
        </label>
        <input
          ref={input}
          id="logo-file"
          name="logo"
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="text-body"
        />
        <div className="flex gap-2">
          <button type="submit" disabled={pending} className={buttonClass}>
            Upload logo
          </button>
          {logoSrc && (
            <button
              type="button"
              disabled={pending}
              className={secondaryButtonClass}
              onClick={() =>
                start(async () => {
                  setNotice(
                    noticeFor(
                      await removeLogo(),
                      "Logo removed. The placeholder is back.",
                    ),
                  );
                })
              }
            >
              Remove logo
            </button>
          )}
        </div>
      </form>
    </div>
  );
}
