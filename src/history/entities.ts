import type { AppDatabase } from "../db/client.js";

export const HISTORY_ENTITY_TYPES = ["character", "note", "whiteboard", "shop"] as const;
export type HistoryEntityType = (typeof HISTORY_ENTITY_TYPES)[number];

export function isHistoryEntityType(value: unknown): value is HistoryEntityType {
  return HISTORY_ENTITY_TYPES.includes(value as HistoryEntityType);
}

/** Everything a revert may need to put back, minus bookkeeping (revision, timestamps). */
export type EntityState = Record<string, unknown> & { document: unknown };

export type LoadedEntity = {
  state: EntityState;
  name: string;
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
  whiteboard: {
    table: "whiteboards",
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
      `SELECT ${cols}, name AS row_name, document_json, revision, created_at FROM ${spec.table} WHERE id = ?`,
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
    name: typeof row.row_name === "string" ? row.row_name : "",
    revision: Math.max(1, Math.floor(Number(row.revision) || 1)),
    createdAt: String(row.created_at ?? ""),
  };
}

function columnValue(c: Spec["columns"][number], state: EntityState): unknown {
  const value = state[c.key];
  if (c.kind === "bool") return value ? 1 : 0;
  return typeof value === "string" ? value : value == null ? null : String(value);
}

function stateName(type: HistoryEntityType, state: EntityState): string | null {
  if (type === "character") {
    const doc = state.document as { character_name?: unknown } | null;
    if (doc && typeof doc.character_name === "string" && doc.character_name.trim()) {
      return doc.character_name;
    }
  }
  return typeof state.name === "string" ? state.name : null;
}

/** Overwrite a live row with `state`, bumping its revision. */
export function writeEntity(
  db: AppDatabase,
  type: HistoryEntityType,
  id: string,
  state: EntityState,
  revision: number,
): void {
  const spec = SPECS[type];
  const values: Record<string, unknown> = {};
  for (const c of spec.columns) values[c.column] = columnValue(c, state);
  const name = stateName(type, state);
  if (name !== null) values.name = name;
  const sets = Object.keys(values).map((col) => `${col} = @${col}`);
  db.prepare(
    `UPDATE ${spec.table}
     SET ${sets.join(", ")}, document_json = @document_json, revision = @revision, updated_at = @updated_at
     WHERE id = @id`,
  ).run({
    ...values,
    document_json: JSON.stringify(state.document ?? {}),
    revision,
    updated_at: new Date().toISOString(),
    id,
  });
}

/** Re-create a deleted row from its snapshot. */
export function insertEntity(
  db: AppDatabase,
  type: HistoryEntityType,
  id: string,
  state: EntityState,
  revision: number,
  createdAt: string,
): void {
  const spec = SPECS[type];
  const values: Record<string, unknown> = {};
  for (const c of spec.columns) values[c.column] = columnValue(c, state);
  const name = stateName(type, state);
  if (name !== null) values.name = name;
  const now = new Date().toISOString();
  const cols = Object.keys(values);
  db.prepare(
    `INSERT INTO ${spec.table} (id, ${cols.join(", ")}, document_json, revision, created_at, updated_at)
     VALUES (@id, ${cols.map((c) => `@${c}`).join(", ")}, @document_json, @revision, @created_at, @updated_at)`,
  ).run({
    ...values,
    id,
    document_json: JSON.stringify(state.document ?? {}),
    revision,
    created_at: createdAt || now,
    updated_at: now,
  });
}
