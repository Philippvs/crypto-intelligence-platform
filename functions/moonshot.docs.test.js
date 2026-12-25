import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'

import { connectMcp, createTestContext } from './moonshot.testkit.js'

const read = (path) => readFile(new URL(`../docs/${path}`, import.meta.url), 'utf8')
const ROUTINES = ['grok/moonshot-discovery-routine.md', 'grok/moonshot-research-agent.md']

/** `start_…`, `save_…` and so on: everything that looks like a tool call. */
const TOOL_LIKE =
  /\b(?:start|get|list|complete|fail|save|upsert|create|reject|add|remove|approve)_[a-z_]+\b/g

function fieldNames(schema) {
  if (schema === null || typeof schema !== 'object') return []
  return [
    ...Object.keys(schema.properties ?? {}),
    ...Object.values(schema).flatMap((nested) => fieldNames(nested)),
  ]
}

async function publishedTools() {
  const mcp = await connectMcp(createTestContext().ctx)
  const { tools } = await mcp.client.listTools()
  await mcp.close()
  return new Map(tools.map((tool) => [tool.name, tool]))
}

test('docs name only tools that exist', async () => {
  const tools = await publishedTools()
  const files = [...ROUTINES, 'moonshot-lab/mcp-tools.md', 'moonshot-lab/workflows.md']
  for (const file of files) {
    const names = new Set((await read(file)).match(TOOL_LIKE))
    assert.ok(names.size > 0, file)
    for (const name of names) assert.ok(tools.has(name), `${file} names unknown tool ${name}`)
  }
})

test('the tool reference covers every Moonshot tool and field', async () => {
  const reference = await read('moonshot-lab/mcp-tools.md')
  const { MOONSHOT_TOOLS } = await import('./lib/mcp/constants.js')
  const tools = await publishedTools()
  for (const name of Object.values(MOONSHOT_TOOLS)) {
    const section = reference.split(`## \`${name}\`\n`)[1]?.split('\n## ')[0]
    assert.ok(section, `${name} is not documented`)
    for (const field of Object.keys(tools.get(name).inputSchema.properties ?? {})) {
      assert.ok(section.includes(`\`${field}\``), `${name}.${field} is not documented`)
    }
  }
})

test('routines name every required field of the tools they fill in', async () => {
  const tools = await publishedTools()
  for (const file of ROUTINES) {
    const prompt = (await read(file)).split('```text')[1].split('```')[0]
    for (const line of prompt.split('\n')) {
      const call = /\b([a-z_]+) with ((?:runId|projectId)\b[^.]*)/.exec(line)
      if (call === null || !tools.has(call[1])) continue
      const { required = [] } = tools.get(call[1]).inputSchema
      for (const field of required) {
        assert.match(call[2], new RegExp(`\\b${field}\\b`), `${file}: ${call[1]} misses ${field}`)
      }
      const known = new Set(fieldNames(tools.get(call[1]).inputSchema))
      for (const word of call[2].match(/\b[a-z]+[A-Z]\w*\b/g) ?? []) {
        assert.ok(known.has(word), `${file}: ${call[1]} has no field ${word}`)
      }
    }
  }
})
