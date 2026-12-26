/** Started by `memory.test.js` in its own process, so that only this work is measured. */
import './lib/index.js'

import { createDefiLlamaClient } from './lib/domain/defillama/client.js'
import { createDefiLlamaService } from './lib/domain/defillama/service.js'

const { projects, projectsMb, fees, feesMb } = JSON.parse(process.argv[2])
const MB = 1024 * 1024
const addressOf = (index) => `0x${String(index).padStart(40, '1')}`

/** One entry after the other, so that building the answer needs little memory itself. */
function answer(count, megabytes, entryOf, start, end) {
  const text = 'x'.repeat(Math.max(0, Math.round((megabytes * MB) / count) - 420))
  const encoder = new TextEncoder()
  let index = -1
  return new Response(
    new ReadableStream({
      pull(controller) {
        if (index === -1) controller.enqueue(encoder.encode(start))
        index += 1
        const isLast = index === count - 1
        const entry = JSON.stringify({ ...entryOf(index), filler: text })
        controller.enqueue(encoder.encode(entry + (isLast ? end : ',')))
        if (isLast) controller.close()
      },
    }),
  )
}
const projectOf = (index) => ({
  id: String(index),
  name: `Project ${index}`,
  slug: `project-${index}`,
  symbol: `P${index}`,
  address: addressOf(index),
  category: 'Lending',
  chains: ['Ethereum', 'Base'],
  methodology: 'Counts all tokens in the contracts of the project.',
  tvl: index,
})
const feesOf = (index) => ({
  defillamaId: String(index),
  slug: `project-${index}`,
  protocolType: 'protocol',
  total7d: 10_000,
  total30d: 40_000,
  total60dto30d: 20_000,
})
const service = createDefiLlamaService({
  client: createDefiLlamaClient(async (input) => {
    const { pathname } = new URL(input)
    if (pathname === '/protocols') return answer(projects, projectsMb, projectOf, '[', ']')
    if (pathname === '/overview/fees') {
      return answer(fees, feesMb, feesOf, '{"protocols":[', ']}')
    }
    if (pathname === '/lite/protocols2') {
      return Response.json({ parentProtocols: [{ id: 'parent#x', name: 'X' }] })
    }
    return Response.json({ total30d: 1 })
  }),
})
const { found } = await service.getProtocol({ contractAddress: addressOf(1) })
const totals = (await service.listFeeTotals()).length
await service.listGrowing({})
const peakMb = Math.round(process.resourceUsage().maxRSS / 1024)
console.log(JSON.stringify({ peakMb, found, totals }))
process.exit()
