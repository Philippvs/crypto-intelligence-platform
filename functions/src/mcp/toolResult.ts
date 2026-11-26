export function jsonToolResult(data: unknown): {
  content: Array<{ type: 'text'; text: string }>
  structuredContent: Record<string, unknown>
} {
  const text = JSON.stringify(data, null, 2)
  const structuredContent =
    data !== null && typeof data === 'object' && !Array.isArray(data)
      ? (data as Record<string, unknown>)
      : { result: data }

  return {
    content: [{ type: 'text' as const, text }],
    structuredContent,
  }
}

export function errorToolResult(message: string): {
  isError: true
  content: Array<{ type: 'text'; text: string }>
} {
  return {
    isError: true,
    content: [{ type: 'text' as const, text: message }],
  }
}
