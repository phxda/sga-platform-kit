"use client";

import {
  ArrowDownIcon,
  ArrowUpIcon,
  Cross2Icon,
  PlusIcon,
} from "@radix-ui/react-icons";
import { useId, useState, type ReactNode } from "react";
import { MultiFilter } from "@/components/filters/multi-filter";
import { buttonClass } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-picker";
import { TextField } from "@/components/ui/field";
import { Select } from "@/components/ui/select";
import { SegmentedControl } from "@/components/ui/tabs";
import { cx } from "@/lib/cx";
import {
  DATE_BUCKETS,
  ENTITY_LABELS,
  findField,
  GROUPABLE_KINDS,
  MEASURE_FNS,
  measureTakes,
  opLabel,
  opsFor,
  outputsOf,
  REPORT_ENTITIES,
  REPORT_LIMITS,
  TITLE_FIELD,
  valueChoices,
  VALUELESS_OPS,
  type ConditionOp,
  type DateBucket,
  type MeasureFn,
  type OptionSources,
  type ReportEntity,
  type ReportField,
} from "@/lib/report-builder";
import type {
  ReportCondition,
  ReportDefinition,
} from "@/lib/schemas/report-definition";

const NONE = "__none";

const MEASURE_FN_LABELS: Record<MeasureFn, string> = {
  count: "Count",
  sum: "Total",
  avg: "Average",
  min: "Lowest / earliest",
  max: "Highest / latest",
};

const BUCKET_CHOICES: Record<DateBucket, string> = {
  day: "Day",
  month: "Month",
  year: "Year",
};

/** A titled group of controls. */
function Part({
  title,
  children,
  aside,
}: {
  title: string;
  children: ReactNode;
  aside?: ReactNode;
}) {
  const id = useId();
  return (
    <fieldset
      aria-labelledby={id}
      className="flex min-w-0 flex-col gap-3 border-t border-line pt-4 first:border-t-0 first:pt-0"
    >
      <div className="flex items-baseline justify-between gap-3">
        <legend id={id} className="contents">
          <span className="font-display text-table font-semibold text-ink">
            {title}
          </span>
        </legend>
        {aside}
      </div>
      {children}
    </fieldset>
  );
}

function SmallButton({
  label,
  onClick,
  children,
  disabled,
}: {
  label: string;
  onClick: () => void;
  children: ReactNode;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      disabled={disabled}
      className={buttonClass("quiet", "sm", true)}
    >
      {children}
    </button>
  );
}

function AddButton({
  onClick,
  children,
  disabled,
}: {
  onClick: () => void;
  children: ReactNode;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={cx(buttonClass("ghost", "sm"), "self-start")}
    >
      <PlusIcon aria-hidden="true" />
      {children}
    </button>
  );
}

// ---------------------------------------------------------------------------------
// Columns (rows mode)
// ---------------------------------------------------------------------------------

function Columns({
  fields,
  columns,
  onChange,
}: {
  fields: readonly ReportField[];
  columns: string[];
  onChange: (columns: string[]) => void;
}) {
  const [adding, setAdding] = useState(false);
  const available = fields.filter((f) => !columns.includes(f.id));
  function move(i: number, by: number) {
    const next = [...columns];
    const [item] = next.splice(i, 1);
    next.splice(i + by, 0, item!);
    onChange(next);
  }
  return (
    <Part title="Columns">
      <ol className="flex flex-col divide-y divide-line rounded-control border border-line">
        {columns.map((id, i) => (
          <li
            key={id}
            className="flex items-center justify-between gap-2 py-0.5 pr-0.5 pl-3"
          >
            <span className="min-w-0 truncate text-table text-ink">
              {findField(fields, id)?.label ?? id}
            </span>
            <span className="flex shrink-0">
              <SmallButton
                label={`Move ${findField(fields, id)?.label ?? id} up`}
                onClick={() => move(i, -1)}
                disabled={i === 0}
              >
                <ArrowUpIcon aria-hidden="true" />
              </SmallButton>
              <SmallButton
                label={`Move ${findField(fields, id)?.label ?? id} down`}
                onClick={() => move(i, 1)}
                disabled={i === columns.length - 1}
              >
                <ArrowDownIcon aria-hidden="true" />
              </SmallButton>
              <SmallButton
                label={`Remove ${findField(fields, id)?.label ?? id}`}
                onClick={() => onChange(columns.filter((c) => c !== id))}
                disabled={columns.length === 1}
              >
                <Cross2Icon aria-hidden="true" />
              </SmallButton>
            </span>
          </li>
        ))}
      </ol>
      {adding ? (
        <Select
          label="Add a column"
          placeholder="Choose a field"
          options={available.map((f) => ({ value: f.id, label: f.label }))}
          onValueChange={(id) => {
            onChange([...columns, id]);
            setAdding(false);
          }}
        />
      ) : (
        <AddButton
          onClick={() => setAdding(true)}
          disabled={
            available.length === 0 || columns.length >= REPORT_LIMITS.columns
          }
        >
          Add column
        </AddButton>
      )}
    </Part>
  );
}

// ---------------------------------------------------------------------------------
// Groupings and measures (totals mode)
// ---------------------------------------------------------------------------------

function Groupings({
  fields,
  groupBy,
  onChange,
}: {
  fields: readonly ReportField[];
  groupBy: NonNullable<ReportDefinition["groupBy"]>;
  onChange: (groupBy: NonNullable<ReportDefinition["groupBy"]>) => void;
}) {
  const groupable = fields.filter((f) => GROUPABLE_KINDS.includes(f.kind));
  function setAt(i: number, field: string) {
    const next = [...groupBy];
    if (field === NONE) next.splice(i);
    else {
      const kind = findField(fields, field)?.kind;
      next[i] = { field, ...(kind === "date" ? { bucket: "month" } : {}) };
    }
    onChange(next);
  }
  const slots = Math.min(REPORT_LIMITS.groups, groupBy.length + 1);
  return (
    <Part title="Grouping">
      {Array.from({ length: slots }, (_, i) => {
        const g = groupBy[i];
        const field = g ? findField(fields, g.field) : undefined;
        const others = groupBy.filter((_, j) => j !== i);
        const options = groupable
          .filter(
            (f) =>
              !others.some((o) => o.field === f.id) &&
              (f.kind !== "multi" ||
                !others.some(
                  (o) => findField(fields, o.field)?.kind === "multi",
                )),
          )
          .map((f) => ({ value: f.id, label: f.label }));
        return (
          <div
            key={i}
            className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_8rem]"
          >
            <Select
              label={i === 0 ? "Group by" : "Then by"}
              value={g?.field ?? NONE}
              options={[
                {
                  value: NONE,
                  label: i === 0 ? "Nothing (one total)" : "Nothing",
                },
                ...options,
              ]}
              onValueChange={(v) => setAt(i, v)}
            />
            {field?.kind === "date" && g && (
              <Select
                label={i === 0 ? "Each" : "Each (then)"}
                value={g.bucket ?? "day"}
                options={DATE_BUCKETS.map((b) => ({
                  value: b,
                  label: BUCKET_CHOICES[b],
                }))}
                onValueChange={(b) => {
                  const next = [...groupBy];
                  next[i] = { field: g.field, bucket: b as DateBucket };
                  onChange(next);
                }}
              />
            )}
          </div>
        );
      })}
    </Part>
  );
}

function Measures({
  entity,
  fields,
  measures,
  onChange,
}: {
  entity: ReportEntity;
  fields: readonly ReportField[];
  measures: NonNullable<ReportDefinition["measures"]>;
  onChange: (measures: NonNullable<ReportDefinition["measures"]>) => void;
}) {
  const numeric = fields.filter((f) => measureTakes("sum", f.kind));
  function setFn(i: number, fn: MeasureFn) {
    const next = [...measures];
    const current = next[i]!;
    if (fn === "count") next[i] = { fn };
    else {
      const keep =
        current.field &&
        measureTakes(fn, findField(fields, current.field)?.kind ?? "text")
          ? current.field
          : numeric[0]?.id;
      next[i] = keep ? { fn, field: keep } : { fn: "count" };
    }
    onChange(next);
  }
  return (
    <Part title="Measures">
      {measures.map((m, i) => {
        const takes = fields.filter((f) => measureTakes(m.fn, f.kind));
        return (
          <div
            key={i}
            className="grid grid-cols-[1fr_auto] items-end gap-2 sm:grid-cols-[9rem_1fr_auto]"
          >
            <Select
              label={`Measure ${i + 1}`}
              value={m.fn}
              options={MEASURE_FNS.filter(
                (fn) => fn === "count" || numeric.length > 0,
              ).map((fn) => ({ value: fn, label: MEASURE_FN_LABELS[fn] }))}
              onValueChange={(fn) => setFn(i, fn as MeasureFn)}
            />
            <div className="col-span-2 row-start-2 sm:col-span-1 sm:row-start-auto">
              {m.fn === "count" ? (
                <p className="flex h-10 items-center text-table text-ink-muted">
                  of {ENTITY_LABELS[entity].plural.toLowerCase()}
                </p>
              ) : (
                <Select
                  label={`Measure ${i + 1} field`}
                  value={m.field}
                  options={takes.map((f) => ({ value: f.id, label: f.label }))}
                  onValueChange={(field) => {
                    const next = [...measures];
                    next[i] = { fn: m.fn, field };
                    onChange(next);
                  }}
                />
              )}
            </div>
            <span className="col-start-2 row-start-1 sm:col-start-auto sm:row-start-auto">
              <SmallButton
                label={`Remove measure ${i + 1}`}
                onClick={() => onChange(measures.filter((_, j) => j !== i))}
                disabled={measures.length === 1}
              >
                <Cross2Icon aria-hidden="true" />
              </SmallButton>
            </span>
          </div>
        );
      })}
      <AddButton
        onClick={() => onChange([...measures, { fn: "count" }])}
        disabled={measures.length >= REPORT_LIMITS.measures}
      >
        Add measure
      </AddButton>
    </Part>
  );
}

// ---------------------------------------------------------------------------------
// Conditions
// ---------------------------------------------------------------------------------

function blankValue(
  field: ReportField,
  op: ConditionOp,
): ReportCondition["value"] {
  if (VALUELESS_OPS.includes(op)) return undefined;
  switch (field.kind) {
    case "text":
      return "";
    case "number":
    case "count":
      return 0;
    case "boolean":
      return true;
    case "date":
      return "";
    default:
      return [];
  }
}

function conditionFor(field: ReportField, sources: Partial<OptionSources>) {
  const op = opsFor(field, sources)[0]!;
  const value = blankValue(field, op);
  return value === undefined
    ? { field: field.id, op }
    : { field: field.id, op, value };
}

function ConditionValue({
  index,
  field,
  condition,
  sources,
  onChange,
}: {
  index: number;
  field: ReportField;
  condition: ReportCondition;
  sources: Partial<OptionSources>;
  onChange: (value: ReportCondition["value"]) => void;
}) {
  const label = `Condition ${index + 1} value`;
  if (VALUELESS_OPS.includes(condition.op)) return null;
  switch (field.kind) {
    case "text":
      return (
        <TextField
          label={label}
          maxLength={200}
          value={typeof condition.value === "string" ? condition.value : ""}
          onChange={(e) => onChange(e.target.value)}
        />
      );
    case "number":
    case "count":
      return (
        <TextField
          label={label}
          type="number"
          inputMode="decimal"
          value={typeof condition.value === "number" ? condition.value : ""}
          onChange={(e) => {
            const n = e.target.valueAsNumber;
            onChange(Number.isFinite(n) ? n : 0);
          }}
        />
      );
    case "date":
      return (
        <DatePicker
          label={label}
          value={
            typeof condition.value === "string" && condition.value
              ? condition.value
              : null
          }
          onValueChange={(day) => onChange(day ?? "")}
        />
      );
    case "boolean":
      return (
        <Select
          label={label}
          value={condition.value === false ? "no" : "yes"}
          options={[
            { value: "yes", label: "Yes" },
            { value: "no", label: "No" },
          ]}
          onValueChange={(v) => onChange(v === "yes")}
        />
      );
    default: {
      const choices = valueChoices(field, sources) ?? [];
      const value = Array.isArray(condition.value) ? condition.value : [];
      return (
        <div className="flex flex-col gap-1.5">
          <span className="text-table font-semibold text-ink">{label}</span>
          <MultiFilter
            label={
              value.length
                ? value
                    .map((v) => choices.find((c) => c.value === v)?.label ?? v)
                    .join(", ")
                    .slice(0, 40)
                : "Choose values"
            }
            options={[...choices]}
            value={value}
            onValueChange={onChange}
          />
        </div>
      );
    }
  }
}

function Conditions({
  fields,
  where,
  sources,
  defaultField,
  onChange,
}: {
  fields: readonly ReportField[];
  /** The field a new condition starts on (the record's title or name). */
  defaultField: string;
  where: ReportCondition[];
  sources: Partial<OptionSources>;
  onChange: (where: ReportCondition[]) => void;
}) {
  function setAt(i: number, c: ReportCondition) {
    const next = [...where];
    next[i] = c;
    onChange(next);
  }
  return (
    <Part title="Conditions">
      {where.length === 0 && (
        <p className="text-caption text-ink-muted">
          Every record the filters choose. Add a condition to narrow it by any
          field.
        </p>
      )}
      {where.map((c, i) => {
        const field = findField(fields, c.field);
        if (!field) return null;
        const ops = opsFor(field, sources);
        return (
          <div
            key={i}
            className="grid grid-cols-1 gap-2 rounded-control border border-line p-3"
            data-testid="report-condition"
          >
            <div className="flex items-end gap-2">
              <div className="min-w-0 flex-1">
                <Select
                  label={`Condition ${i + 1} field`}
                  value={c.field}
                  options={fields.map((f) => ({ value: f.id, label: f.label }))}
                  onValueChange={(id) => {
                    const next = findField(fields, id);
                    if (next) setAt(i, conditionFor(next, sources));
                  }}
                />
              </div>
              <SmallButton
                label={`Remove condition ${i + 1}`}
                onClick={() => onChange(where.filter((_, j) => j !== i))}
              >
                <Cross2Icon aria-hidden="true" />
              </SmallButton>
            </div>
            <Select
              label={`Condition ${i + 1} comparison`}
              value={c.op}
              options={ops.map((op) => ({
                value: op,
                label: opLabel(field.kind, op),
              }))}
              onValueChange={(op) => {
                const value = VALUELESS_OPS.includes(op as ConditionOp)
                  ? undefined
                  : VALUELESS_OPS.includes(c.op)
                    ? blankValue(field, op as ConditionOp)
                    : c.value;
                setAt(
                  i,
                  value === undefined
                    ? { field: c.field, op: op as ConditionOp }
                    : { field: c.field, op: op as ConditionOp, value },
                );
              }}
            />
            <ConditionValue
              index={i}
              field={field}
              condition={c}
              sources={sources}
              onChange={(value) => setAt(i, { ...c, value })}
            />
          </div>
        );
      })}
      <AddButton
        onClick={() =>
          onChange([
            ...where,
            conditionFor(
              fields.find((f) => f.id === defaultField) ?? fields[0]!,
              sources,
            ),
          ])
        }
        disabled={where.length >= REPORT_LIMITS.conditions}
      >
        Add condition
      </AddButton>
    </Part>
  );
}

// ---------------------------------------------------------------------------------
// The whole panel
// ---------------------------------------------------------------------------------

export function BuilderControls({
  definition,
  fields,
  sources,
  onEntityChange,
  onModeChange,
  onChange,
}: {
  definition: ReportDefinition;
  fields: readonly ReportField[];
  sources: Partial<OptionSources>;
  onEntityChange: (entity: ReportEntity) => void;
  onModeChange: (mode: "list" | "summary") => void;
  onChange: (patch: Partial<ReportDefinition>) => void;
}) {
  const d = definition;
  const outputs = outputsOf(d, fields);
  const sort = d.sort?.[0];
  const grouped = d.mode === "summary" && (d.groupBy?.length ?? 0) > 0;
  const [limitText, setLimitText] = useState(
    String(d.limit ?? REPORT_LIMITS.defaultRows),
  );
  const [syncedLimit, setSyncedLimit] = useState(d.limit);
  if (syncedLimit !== d.limit) {
    setSyncedLimit(d.limit);
    setLimitText(String(d.limit ?? REPORT_LIMITS.defaultRows));
  }

  return (
    <div className="flex flex-col gap-4">
      <Part title="Records">
        <Select
          label="Report on"
          value={d.entity}
          options={REPORT_ENTITIES.map((e) => ({
            value: e,
            label: ENTITY_LABELS[e].plural,
          }))}
          onValueChange={(e) => onEntityChange(e as ReportEntity)}
        />
        <SegmentedControl
          label="Show"
          value={d.mode}
          options={[
            { value: "list", label: "One row per record" },
            { value: "summary", label: "Totals" },
          ]}
          onValueChange={(m) => onModeChange(m as "list" | "summary")}
        />
      </Part>

      {d.mode === "list" ? (
        <Columns
          fields={fields}
          columns={d.columns ?? []}
          onChange={(columns) => onChange({ columns })}
        />
      ) : (
        <>
          <Groupings
            fields={fields}
            groupBy={d.groupBy ?? []}
            onChange={(groupBy) => onChange({ groupBy })}
          />
          <Measures
            entity={d.entity}
            fields={fields}
            measures={d.measures ?? []}
            onChange={(measures) => onChange({ measures })}
          />
        </>
      )}

      <Conditions
        fields={fields}
        where={d.where ?? []}
        sources={sources}
        defaultField={TITLE_FIELD[d.entity]}
        onChange={(where) => onChange({ where })}
      />

      <Part title="Sort and display">
        <div className="grid grid-cols-1 gap-2">
          <Select
            label="Sort by"
            value={sort?.by ?? NONE}
            options={[
              { value: NONE, label: "Default order" },
              ...outputs.map((o) => ({ value: o.key, label: o.label })),
            ]}
            onValueChange={(by) =>
              onChange({
                sort: by === NONE ? [] : [{ by, dir: sort?.dir ?? "asc" }],
              })
            }
          />
          {sort && (
            <Select
              label="Direction"
              value={sort.dir ?? "asc"}
              options={[
                { value: "asc", label: "Ascending" },
                { value: "desc", label: "Descending" },
              ]}
              onValueChange={(dir) =>
                onChange({
                  sort: [{ by: sort.by, dir: dir as "asc" | "desc" }],
                })
              }
            />
          )}
        </div>
        <TextField
          label="Rows to show"
          type="number"
          inputMode="numeric"
          min={1}
          max={REPORT_LIMITS.rows}
          hint={`Up to ${REPORT_LIMITS.rows}.`}
          value={limitText}
          onChange={(e) => {
            setLimitText(e.target.value);
            const n = e.target.valueAsNumber;
            if (Number.isInteger(n) && n >= 1 && n <= REPORT_LIMITS.rows)
              onChange({ limit: n });
          }}
        />
        {d.mode === "summary" && (
          <div className="flex flex-col gap-1.5">
            <SegmentedControl
              label="Display"
              value={d.display?.kind ?? "table"}
              options={[
                { value: "table", label: "Table" },
                ...(grouped ? [{ value: "bar", label: "Bar chart" }] : []),
              ]}
              onValueChange={(kind) =>
                onChange({
                  display: {
                    kind: kind as "table" | "bar",
                    ...(d.display?.measure !== undefined
                      ? { measure: d.display.measure }
                      : {}),
                  },
                })
              }
            />
            {!grouped && (
              <p className="text-caption text-ink-muted">
                A bar chart needs a grouping.
              </p>
            )}
          </div>
        )}
        {d.mode === "summary" &&
          d.display?.kind === "bar" &&
          (d.measures?.length ?? 0) > 1 && (
            <Select
              label="Chart shows"
              value={String(d.display.measure ?? 0)}
              options={outputs
                .filter((o) => /^m\d+$/.test(o.key))
                .map((o) => ({ value: o.key.slice(1), label: o.label }))}
              onValueChange={(m) =>
                onChange({ display: { kind: "bar", measure: Number(m) } })
              }
            />
          )}
      </Part>
    </div>
  );
}
