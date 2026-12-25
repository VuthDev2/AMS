export type Relationship<T> = T | T[] | null

export function firstRelation<T>(value: Relationship<T> | undefined): T | null {
  if (Array.isArray(value)) return value[0] ?? null
  return value ?? null
}
