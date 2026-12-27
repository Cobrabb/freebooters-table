import type { AppDatabase } from "../db/client.js";

export const HISTORY_ENTITY_TYPES = ["character", "note", "shop"] as const;
export type HistoryEntityType = (typeof HISTORY_ENTITY_TYPES)[number];

export type EntityState = Record<string, unknown> & { document: unknown };

export type LoadedEntity = {
  state: EntityState;
  revision: number;
  createdAt: string;
};

type Spec = {
  table: string;
  columns: Array<{ column: string; key: string; kind: "text" | "bool" }>;
};

const OWNER_COLUMNS: Spec["columns"] = [
  { column: "owner_id", key: "ownerId", kind: "text" },
  { column: "owner_name", key: "ownerName", kind: "text" },
];

const SPECS: Record<HistoryEntityType, Spec> = {
  character: {
    table: "characters",
    // `name` mirrors document.character_name, so it is not tracked separately.
    columns: [
      ...OWNER_COLUMNS,
      { column: "archived", key: "archived", kind: "bool" },
      { column: "dead", key: "dead", kind: "bool" },
      { column: "inheritance_claimed", key: "inheritanceClaimed", kind: "bool" },
      { column: "offerable", key: "offerable", kind: "bool" },
    ],
  },
  note: {
    table: "notes",
    columns: [
      { column: "name", key: "name", kind: "text" },
      ...OWNER_COLUMNS,
      { column: "visibility", key: "visibility", kind: "text" },
      { column: "archived", key: "archived", kind: "bool" },
    ],
  },
  shop: {
    table: "shops",
    columns: [
      { column: "name", key: "name", kind: "text" },
      { column: "active", key: "active", kind: "bool" },
    ],
  },
};

function parseJson(raw: unknown): unknown {
  if (typeof raw !== "string") return {};
  try {
    return JSON.parse(raw);
  } catch {
    return {};
  }
}

export function loadEntity(
  db: AppDatabase,
  type: HistoryEntityType,
  id: string,
): LoadedEntity | null {
  const spec = SPECS[type];
  const cols = spec.columns.map((c) => c.column).join(", ");
  const row = db
    .prepare(
      `SELECT ${cols}, document_json, revision, created_at FROM ${spec.table} WHERE id = ?`,
    )
    .get(id) as Record<string, unknown> | undefined;
  if (!row) return null;
  const state: EntityState = { document: parseJson(row.document_json) };
  for (const c of spec.columns) {
    const value = row[c.column];
    state[c.key] = c.kind === "bool" ? Number(value) === 1 : value ?? null;
  }
  return {
    state,
    revision: Math.max(1, Math.floor(Number(row.revision) || 1)),
    createdAt: String(row.created_at ?? ""),
  };
}
