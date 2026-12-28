/**
 * Class Load (carry base). Capacity = this + STR modifier.
 * Cleric 8, Fighter 10, Thief 6, Magic-User 4.
 * Null when the class is not one of those four.
 */
export function classLoadBase(className) {
  const n = String(className || "").trim().toLowerCase();
  if (n.startsWith("fight")) return 10;
  if (n.startsWith("cler")) return 8;
  if (n.startsWith("thief")) return 6;
  if (n.startsWith("magic")) return 4;
  return null;
}

/** Set Load from class (when recognized) and Capacity from STR + Load. */
export function applyCarryCapacity(doc) {
  const load = classLoadBase(doc.class);
  if (load != null) doc.capacity_mod = load;
  else if (!Number.isFinite(doc.capacity_mod)) doc.capacity_mod = 0;
  const str = Number(doc.STR);
  doc.capacity = (Number.isFinite(str) ? str : 0) + doc.capacity_mod;
}

export function normalizeWeight(value) {
  const weight = Number(value);
  return Number.isFinite(weight) ? Math.max(0, weight) : 0;
}

export function readWeightInput(input) {
  const weight = normalizeWeight(input.value);
  if (Number(input.value) < 0) input.value = "0";
  return weight;
}

/** Each gear row contributes its weight once, independent of uses or equipment. */
export function carriedWeight(gear) {
  return (gear || []).reduce((sum, item) => sum + normalizeWeight(item.weight), 0);
}
