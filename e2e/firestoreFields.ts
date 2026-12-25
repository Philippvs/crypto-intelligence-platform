/** Plain values in the format of the Firestore REST API, for seeding the emulator. */
export type Json = string | number | null | Json[] | { [key: string]: Json }

function toValue(value: Json): object {
  if (value === null) return { nullValue: null }
  if (typeof value === 'string') return { stringValue: value }
  if (typeof value === 'number') return { doubleValue: value }
  if (Array.isArray(value)) return { arrayValue: { values: value.map(toValue) } }
  return { mapValue: { fields: toFields(value) } }
}

export function toFields(record: { [key: string]: Json }): Record<string, object> {
  return Object.fromEntries(Object.entries(record).map(([key, value]) => [key, toValue(value)]))
}
