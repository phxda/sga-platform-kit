// Definitions for unit tests. Not used by the app.
import type { CustomFieldDef, CustomFieldType } from "./types";

/** A definition of the given type: key = type, select types get Fall and Spring. */
export function def(
  fieldType: CustomFieldType,
  overrides: Partial<CustomFieldDef> = {},
): CustomFieldDef {
  return {
    id: `id-${overrides.key ?? fieldType}`,
    entity: "initiative",
    key: fieldType,
    label: fieldType === "number" ? "Budget" : "Field",
    fieldType,
    options:
      fieldType === "single_select" || fieldType === "multi_select"
        ? [
            { value: "fall", label: "Fall" },
            { value: "spring", label: "Spring" },
          ]
        : [],
    required: false,
    helpText: null,
    sortOrder: 0,
    isArchived: false,
    ...overrides,
  };
}
