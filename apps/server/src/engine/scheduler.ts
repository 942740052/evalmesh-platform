import type { EvalMeshDB } from '../db/database.js';
import { mapScheduleRow } from './governance.js';
import { createAndExecuteRun } from './runner.js';
import { nowIso } from '../utils/id.js';

export interface SchedulerHandle {
  stop: () => void;
}

/**
 * Opt-in in-process background scheduler for `eval_schedules`.
 * Disabled by default to avoid unexpected external LLM quota consumption during local dev.
 * Enable via `EVALMESH_ENABLE_SCHEDULER=true`.
 */
export function startBackgroundScheduler(db: EvalMeshDB): SchedulerHandle {
  if (process.env.EVALMESH_ENABLE_SCHEDULER !== 'true') {
    return { stop: () => {} };
  }

  const inFlight = new Set<string>();
  const tickMs = 60_000;

  const tick = async () => {
    const rows = db.sqlite
      .prepare(`SELECT * FROM eval_schedules WHERE enabled = 1`)
      .all() as Array<Record<string, unknown>>;

    const nowMs = Date.now();
    for (const row of rows) {
      const sched = mapScheduleRow(row);
      if (inFlight.has(sched.id)) continue;

      const intervalMs = Math.max(5, sched.intervalMinutes) * 60_000;
      const lastMs = sched.lastTriggeredAt ? Date.parse(sched.lastTriggeredAt) : 0;
      if (lastMs && nowMs - lastMs < intervalMs) continue;

      inFlight.add(sched.id);
      try {
        const run = await createAndExecuteRun(db, {
          projectId: sched.projectId,
          targetVersion: sched.targetVersion,
          datasetId: sched.datasetId,
          gateId: sched.gateId,
          metricCodes: sched.metricCodes,
          triggerSource: 'schedule',
          dispatchToSinks: true,
          waitForCompletion: true,
        });
        db.sqlite
          .prepare(
            `UPDATE eval_schedules SET last_run_id = ?, last_verdict = ?, last_triggered_at = ? WHERE id = ?`,
          )
          .run(run.id, run.gateVerdict, nowIso(), sched.id);
        console.log(
          `[Scheduler] 已自动执行巡检「${sched.name}」: ${run.runNo} (${run.gateVerdict})`,
        );
      } catch (err) {
        console.error(
          `[Scheduler] 巡检「${sched.name}」执行失败:`,
          err instanceof Error ? err.message : err,
        );
      } finally {
        inFlight.delete(sched.id);
      }
    }
  };

  console.log('[Scheduler] 后台定时巡检调度器已启用（轮询周期 60s）');
  const timer = setInterval(() => {
    void tick();
  }, tickMs);
  timer.unref();

  return {
    stop: () => {
      clearInterval(timer);
    },
  };
}
