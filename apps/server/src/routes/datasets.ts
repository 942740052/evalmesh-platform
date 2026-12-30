import { Router } from 'express';
import {
  ERROR_CODES,
  batchAddCasesSchema,
  createDatasetSchema,
  updateDatasetCaseSchema,
  type DataSource,
  type DatasetCase,
} from '@evalmesh/shared';
import type { EvalMeshDB } from '../db/database.js';
import { AppError, sendSuccess, validateBody } from '../middleware/context.js';
import { requireRole } from '../middleware/auth.js';
import { syncDatasetFromDataSource } from '../engine/data-mesh.js';
import { mapDatasetRow } from '../engine/runner.js';
import { genId, nowIso, safeJsonParse } from '../utils/id.js';
import { sanitizeDownloadFilename } from '../utils/url-guard.js';

export function createDatasetsRouter(db: EvalMeshDB): Router {
  const router = Router();

  router.get('/', (req, res) => {
    const rows = db.sqlite
      .prepare(
        `SELECT d.*,
                (SELECT COUNT(*) FROM dataset_cases c WHERE c.dataset_id = d.id) AS case_count,
                (SELECT COUNT(*) FROM eval_runs r WHERE r.dataset_id = d.id) AS run_count
         FROM datasets d
         ORDER BY d.updated_at DESC`,
      )
      .all() as Array<Record<string, unknown>>;
    sendSuccess(req, res, rows.map(mapDatasetRow));
  });

  router.get('/:id', (req, res, next) => {
    const id = String(req.params.id);
    const row = db.sqlite
      .prepare(
        `SELECT d.*,
                (SELECT COUNT(*) FROM dataset_cases c WHERE c.dataset_id = d.id) AS case_count,
                (SELECT COUNT(*) FROM eval_runs r WHERE r.dataset_id = d.id) AS run_count
         FROM datasets d WHERE d.id = ? OR d.code = ?`,
      )
      .get(id, id) as Record<string, unknown> | undefined;
    if (!row) {
      next(new AppError(404, ERROR_CODES.NOT_FOUND, '评测数据集不存在'));
      return;
    }

    const dataset = mapDatasetRow(row);
    const caseRows = db.sqlite
      .prepare(`SELECT * FROM dataset_cases WHERE dataset_id = ? ORDER BY created_at DESC, external_id ASC`)
      .all(dataset.id) as Array<Record<string, unknown>>;

    const cases: DatasetCase[] = caseRows.map((c) => ({
      id: String(c.id),
      datasetId: String(c.dataset_id),
      externalId: String(c.external_id),
      input: safeJsonParse(String(c.input_json), {}),
      expected: safeJsonParse(String(c.expected_json), {}),
      context: String(c.context_text ?? ''),
      tags: safeJsonParse(String(c.tags_json ?? '[]'), []),
      difficulty: c.difficulty as DatasetCase['difficulty'],
      createdAt: String(c.created_at),
    }));

    sendSuccess(req, res, { ...dataset, cases });
  });

  router.post('/', requireRole('admin', 'qa', 'data_eng'), validateBody(createDatasetSchema), (req, res, next) => {
    const body = req.body as ReturnType<typeof createDatasetSchema.parse>;
    const exists = db.sqlite
      .prepare(`SELECT id FROM datasets WHERE code = ?`)
      .get(body.code);
    if (exists) {
      next(new AppError(409, ERROR_CODES.CONFLICT, `数据集编码 ${body.code} 已存在`));
      return;
    }

    let sourcePlatform: string | null = null;
    let sourceTable: string | null = null;
    if (body.sourceId) {
      const src = db.sqlite
        .prepare(`SELECT platform_name, source_table FROM data_sources WHERE id = ?`)
        .get(body.sourceId) as { platform_name: string; source_table: string } | undefined;
      if (src) {
        sourcePlatform = src.platform_name;
        sourceTable = src.source_table;
      }
    }

    const id = genId('ds');
    const now = nowIso();
    db.sqlite
      .prepare(
        `INSERT INTO datasets (
          id, code, name, description, version, domain, tags_json, source_id, source_platform, source_table, lineage_snapshot_id, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?)`,
      )
      .run(
        id,
        body.code,
        body.name,
        body.description,
        body.version,
        body.domain,
        JSON.stringify(body.tags),
        body.sourceId ?? null,
        sourcePlatform,
        sourceTable,
        now,
        now,
      );

    const created = db.sqlite
      .prepare(`SELECT d.*, 0 AS case_count FROM datasets d WHERE d.id = ?`)
      .get(id) as Record<string, unknown>;
    sendSuccess(req, res, mapDatasetRow(created), 201);
  });

  router.post('/:id/cases', requireRole('admin', 'qa', 'data_eng'), validateBody(batchAddCasesSchema), (req, res, next) => {
    const dsRow = db.sqlite
      .prepare(`SELECT id FROM datasets WHERE id = ?`)
      .get(String(req.params.id)) as { id: string } | undefined;
    if (!dsRow) {
      next(new AppError(404, ERROR_CODES.NOT_FOUND, '评测数据集不存在'));
      return;
    }

    const body = req.body as ReturnType<typeof batchAddCasesSchema.parse>;
    const now = nowIso();
    const stmt = db.sqlite.prepare(`
      INSERT INTO dataset_cases (
        id, dataset_id, external_id, input_json, expected_json, context_text, tags_json, difficulty, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(dataset_id, external_id) DO UPDATE SET
        input_json = excluded.input_json,
        expected_json = excluded.expected_json,
        context_text = excluded.context_text,
        tags_json = excluded.tags_json,
        difficulty = excluded.difficulty
    `);

    let inserted = 0;
    for (const item of body.cases) {
      const extId = item.externalId ?? `CASE-${Date.now().toString().slice(-5)}-${inserted + 1}`;
      stmt.run(
        genId('case'),
        dsRow.id,
        extId,
        JSON.stringify(item.input),
        JSON.stringify(item.expected),
        item.context,
        JSON.stringify(item.tags),
        item.difficulty,
        now,
      );
      inserted++;
    }

    db.sqlite.prepare(`UPDATE datasets SET updated_at = ? WHERE id = ?`).run(now, dsRow.id);
    sendSuccess(req, res, { datasetId: dsRow.id, upsertedCount: inserted }, 201);
  });

  router.get('/:id/export', (req, res, next) => {
    const id = String(req.params.id);
    const dsRow = db.sqlite
      .prepare(
        `SELECT d.*, (SELECT COUNT(*) FROM dataset_cases c WHERE c.dataset_id = d.id) AS case_count
         FROM datasets d WHERE d.id = ? OR d.code = ?`,
      )
      .get(id, id) as Record<string, unknown> | undefined;
    if (!dsRow) {
      next(new AppError(404, ERROR_CODES.NOT_FOUND, '评测数据集不存在'));
      return;
    }
    const dataset = mapDatasetRow(dsRow);
    const caseRows = db.sqlite
      .prepare(`SELECT * FROM dataset_cases WHERE dataset_id = ? ORDER BY external_id ASC`)
      .all(dataset.id) as Array<Record<string, unknown>>;

    const lines = caseRows.map((c) =>
      JSON.stringify({
        externalId: String(c.external_id),
        input: safeJsonParse(String(c.input_json), {}),
        expected: safeJsonParse(String(c.expected_json), {}),
        context: String(c.context_text ?? ''),
        tags: safeJsonParse(String(c.tags_json ?? '[]'), []),
        difficulty: String(c.difficulty ?? 'medium'),
      }),
    );
    const jsonl = lines.join('\n');
    const safeFilename = sanitizeDownloadFilename(`${dataset.code}-${dataset.version}.jsonl`, 'dataset.jsonl');

    if (req.query.format === 'json') {
      sendSuccess(req, res, {
        id: dataset.id,
        code: dataset.code,
        version: dataset.version,
        filename: safeFilename,
        count: lines.length,
        jsonl,
      });
      return;
    }

    res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${safeFilename}"`);
    res.send(jsonl);
  });

  router.delete('/:id', requireRole('admin', 'qa', 'data_eng'), (req, res, next) => {
    const id = String(req.params.id);
    const dsRow = db.sqlite
      .prepare(`SELECT id FROM datasets WHERE id = ?`)
      .get(id) as { id: string } | undefined;
    if (!dsRow) {
      next(new AppError(404, ERROR_CODES.NOT_FOUND, '评测数据集不存在'));
      return;
    }

    const runRef = db.sqlite
      .prepare(`SELECT COUNT(*) AS cnt FROM eval_runs WHERE dataset_id = ?`)
      .get(id) as { cnt: number };
    const schedRef = db.sqlite
      .prepare(`SELECT COUNT(*) AS cnt FROM eval_schedules WHERE dataset_id = ?`)
      .get(id) as { cnt: number };

    if (Number(runRef.cnt) > 0 || Number(schedRef.cnt) > 0) {
      next(
        new AppError(
          409,
          ERROR_CODES.CONFLICT,
          '该数据集已被历史评测任务或巡检计划引用，请先清理关联记录后再删除',
        ),
      );
      return;
    }

    db.sqlite.prepare(`DELETE FROM datasets WHERE id = ?`).run(id);
    sendSuccess(req, res, { id, deleted: true });
  });

  router.patch(
    '/:id/cases/:caseId',
    requireRole('admin', 'qa', 'data_eng'),
    validateBody(updateDatasetCaseSchema),
    (req, res, next) => {
      const datasetId = String(req.params.id);
      const caseId = String(req.params.caseId);
      const row = db.sqlite
        .prepare(`SELECT * FROM dataset_cases WHERE dataset_id = ? AND id = ?`)
        .get(datasetId, caseId) as Record<string, unknown> | undefined;
      if (!row) {
        next(new AppError(404, ERROR_CODES.NOT_FOUND, '评测用例不存在'));
        return;
      }

      const body = req.body as ReturnType<typeof updateDatasetCaseSchema.parse>;
      const nextInput = body.input ?? safeJsonParse(String(row.input_json), {});
      const nextExpected = body.expected ?? safeJsonParse(String(row.expected_json), {});
      const nextContext = body.context ?? String(row.context_text ?? '');
      const nextTags = body.tags ?? safeJsonParse<string[]>(String(row.tags_json ?? '[]'), []);
      const nextDifficulty = body.difficulty ?? (row.difficulty as DatasetCase['difficulty']);
      const now = nowIso();

      db.sqlite
        .prepare(
          `UPDATE dataset_cases SET
            input_json = ?, expected_json = ?, context_text = ?, tags_json = ?, difficulty = ?
           WHERE dataset_id = ? AND id = ?`,
        )
        .run(
          JSON.stringify(nextInput),
          JSON.stringify(nextExpected),
          nextContext,
          JSON.stringify(nextTags),
          nextDifficulty,
          datasetId,
          caseId,
        );
      db.sqlite.prepare(`UPDATE datasets SET updated_at = ? WHERE id = ?`).run(now, datasetId);

      const updated: DatasetCase = {
        id: caseId,
        datasetId,
        externalId: String(row.external_id),
        input: nextInput,
        expected: nextExpected,
        context: nextContext,
        tags: nextTags,
        difficulty: nextDifficulty,
        createdAt: String(row.created_at),
      };
      sendSuccess(req, res, updated);
    },
  );

  router.delete('/:id/cases/:caseId', requireRole('admin', 'qa', 'data_eng'), (req, res, next) => {
    const datasetId = String(req.params.id);
    const caseId = String(req.params.caseId);
    const result = db.sqlite
      .prepare(`DELETE FROM dataset_cases WHERE dataset_id = ? AND id = ?`)
      .run(datasetId, caseId);
    if (result.changes === 0) {
      next(new AppError(404, ERROR_CODES.NOT_FOUND, '评测用例不存在'));
      return;
    }
    db.sqlite.prepare(`UPDATE datasets SET updated_at = ? WHERE id = ?`).run(nowIso(), datasetId);
    sendSuccess(req, res, { deleted: true });
  });

  router.post('/:id/sync', requireRole('admin', 'qa', 'data_eng'), async (req, res, next) => {
    try {
      const dsId = String(req.params.id);
      const dsRow = db.sqlite
        .prepare(
          `SELECT d.*, (SELECT COUNT(*) FROM dataset_cases c WHERE c.dataset_id = d.id) AS case_count
           FROM datasets d WHERE d.id = ?`,
        )
        .get(dsId) as Record<string, unknown> | undefined;
      if (!dsRow) {
        next(new AppError(404, ERROR_CODES.NOT_FOUND, '评测数据集不存在'));
        return;
      }
      const dataset = mapDatasetRow(dsRow);
      if (!dataset.sourceId) {
        next(
          new AppError(
            409,
            ERROR_CODES.CONFLICT,
            '该数据集未绑定上游数据中台数据源，无法执行自动同步',
          ),
        );
        return;
      }

      const srcRow = db.sqlite
        .prepare(`SELECT * FROM data_sources WHERE id = ?`)
        .get(dataset.sourceId) as Record<string, unknown> | undefined;
      if (!srcRow) {
        next(new AppError(404, ERROR_CODES.NOT_FOUND, '关联的数据中台数据源不存在'));
        return;
      }

      const source: DataSource = {
        id: String(srcRow.id),
        code: String(srcRow.code),
        name: String(srcRow.name),
        platformName: String(srcRow.platform_name),
        connectorType: srcRow.connector_type as DataSource['connectorType'],
        endpointUrl: String(srcRow.endpoint_url),
        sourceTable: String(srcRow.source_table),
        domain: String(srcRow.domain),
        description: String(srcRow.description ?? ''),
        status: srcRow.status as DataSource['status'],
        lastSyncedAt: srcRow.last_synced_at ? String(srcRow.last_synced_at) : null,
        createdAt: String(srcRow.created_at),
      };

      const syncResult = await syncDatasetFromDataSource(db, dataset, source);
      sendSuccess(req, res, syncResult);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
