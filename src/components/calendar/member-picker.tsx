"use client";

import { usePathname, useRouter } from "next/navigation";
import { Select } from "@/components/ui/select";

/** Leadership: whose calendar to show. "me" is the default, "all" is everyone. */
export function MemberPicker({
  members,
  value,
}: {
  members: { id: string; name: string }[];
  value: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  return (
    <div className="max-w-xs">
      <Select
        label="Whose calendar"
        value={value}
        onValueChange={(next) =>
          router.push(next === "me" ? pathname : `${pathname}?member=${next}`)
        }
        options={[
          { value: "me", label: "My calendar" },
          { value: "all", label: "Everyone" },
          ...members.map((m) => ({ value: m.id, label: m.name })),
        ]}
      />
    </div>
  );
}
