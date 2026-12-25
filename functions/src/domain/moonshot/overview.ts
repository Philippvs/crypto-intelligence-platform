import type { MoonshotContext } from './context'
import { getDiscoveryHistory } from './discovery'
import { listProjects } from './projects'
import { listPendingResearch } from './research'

/** Everything needed to judge the latest discovery run without knowing any id. */
export async function getResearchOverview(ctx: MoonshotContext) {
  const [{ runs, totalRuns }, { projects }, research] = await Promise.all([
    getDiscoveryHistory(ctx, 1),
    listProjects(ctx, {}),
    listPendingResearch(ctx),
  ])
  const latestRun = runs[0] ?? null
  const touched = new Set([
    ...(latestRun?.discoveredProjectIds ?? []),
    ...(latestRun?.updatedProjectIds ?? []),
  ])
  return {
    now: ctx.now().toISOString(),
    totalRuns,
    latestRun,
    projectsOfLatestRun: projects.filter((project) => touched.has(project.id)),
    waitingForUserDecision: research.waitingForUserDecision,
    approvedWaitingForGrok: research.approvedWaitingForAgent,
    researchRunning: research.running,
  }
}
