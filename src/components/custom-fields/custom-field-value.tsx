import { PersonChip } from "@/components/ui/avatar";
import { cx } from "@/lib/cx";
import {
  formatCustomFieldValue,
  NO_MEMBERS,
  type MemberNames,
} from "@/lib/custom-fields/engine";
import {
  isEmptyValue,
  sortDefs,
  type CustomFieldDef,
  type CustomFieldValues,
} from "@/lib/custom-fields/types";

/**
 * One stored value as people read it. `compact` is for table cells: one line, smaller
 * chips. Text is never coloured by value; empty reads "Not set".
 */
export function CustomFieldValue({
  def,
  value,
  members = NO_MEMBERS,
  compact = false,
}: {
  def: CustomFieldDef;
  value: unknown;
  members?: MemberNames;
  compact?: boolean;
}) {
  const text = formatCustomFieldValue(def, value, members);
  if (text === null) {
    return (
      <span className={cx("text-ink-subtle", compact && "whitespace-nowrap")}>
        Not set
      </span>
    );
  }
  switch (def.fieldType) {
    case "url":
      return (
        <a
          href={String(value)}
          target="_blank"
          rel="noopener noreferrer"
          className="block max-w-full truncate text-ink-link underline-offset-2 hover:underline"
        >
          {String(value).replace(/^https?:\/\//i, "")}
        </a>
      );
    case "member":
      return <PersonChip name={text} size={compact ? 20 : 22} />;
    case "multi_select": {
      const labels = (Array.isArray(value) ? value : [value]).map(
        (item) =>
          def.options.find((o) => o.value === item)?.label ?? String(item),
      );
      return (
        <span
          className={cx(
            "flex gap-1",
            compact ? "flex-nowrap overflow-hidden" : "flex-wrap",
          )}
        >
          {labels.map((label) => (
            <span
              key={label}
              className="rounded-control border border-line bg-surface-sunken px-1.5 py-px text-caption whitespace-nowrap text-ink"
            >
              {label}
            </span>
          ))}
        </span>
      );
    }
    case "number":
    case "date":
      return (
        <span className={cx("tabular-nums", compact && "whitespace-nowrap")}>
          {text}
        </span>
      );
    case "long_text":
      return (
        <span
          className={cx(
            compact ? "line-clamp-1" : "max-w-[68ch] whitespace-pre-line",
          )}
        >
          {text}
        </span>
      );
    default:
      return (
        <span className={cx(compact && "block max-w-64 truncate")}>{text}</span>
      );
  }
}

/**
 * A record's custom fields as label/value pairs, for detail pages. Active fields always
 * show (empty ones read "Not set"); archived fields show only while they hold a value.
 */
export function CustomFieldList({
  defs,
  values,
  members = NO_MEMBERS,
  className,
}: {
  defs: CustomFieldDef[];
  values: CustomFieldValues;
  members?: MemberNames;
  className?: string;
}) {
  const shown = sortDefs(defs).filter(
    (def) => !def.isArchived || !isEmptyValue(values[def.key]),
  );
  if (shown.length === 0) return null;
  return (
    <dl
      className={cx(
        "grid grid-cols-[minmax(7rem,auto)_1fr] gap-x-4 gap-y-2.5 text-table",
        className,
      )}
    >
      {shown.map((def) => (
        <div key={def.id} className="contents">
          <dt className="text-ink-muted">{def.label}</dt>
          <dd className="min-w-0 text-ink">
            <CustomFieldValue
              def={def}
              value={values[def.key]}
              members={members}
            />
          </dd>
        </div>
      ))}
    </dl>
  );
}
