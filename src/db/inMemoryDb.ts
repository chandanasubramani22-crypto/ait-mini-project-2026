import { getTableColumns, getTableName, type SQL } from 'drizzle-orm';
import { PgDialect, type PgColumn, type PgTable } from 'drizzle-orm/pg-core';

type Row = Record<string, unknown>;
type JoinedRow = Record<string, Row>;

interface TableStore {
  nextId: number;
  rows: Row[];
}

interface MemoryStoreState {
  tables: Map<string, TableStore>;
}

declare global {
  var _inMemoryDbState: MemoryStoreState | undefined;
}

const dialect = new PgDialect();

const UNIQUE_KEYS: Record<string, string[]> = {
  users: ['uid'],
  campus_locations: ['slug'],
};

const COLUMN_DEFAULTS: Record<string, Record<string, () => unknown>> = {
  users: {
    displayName: () => 'Campus Visitor',
    role: () => 'student',
    createdAt: () => new Date(),
  },
  campus_locations: {
    altName: () => '',
    latitude: () => null,
    longitude: () => null,
    width: () => 46,
    height: () => 30,
    buildingCode: () => '',
    description: () => '',
    departments: () => [],
    facilities: () => [],
    searchableRooms: () => [],
    accessible: () => true,
    walkable: () => true,
    sourceUrl: () => 'https://aitckm.edu.in/',
    verified: () => false,
    updatedAt: () => new Date(),
  },
  pathways: {
    distanceStatus: () => 'estimated',
    pathType: () => 'pedestrian_walkway',
    accessible: () => true,
    restricted: () => false,
    verified: () => true,
    bidirectional: () => true,
    directionNote: () => '',
    notes: () => '',
  },
  landmark_images: {
    folderCategory: () => 'Other verified facilities',
    descriptor: () => [],
    sourceType: () => 'admin_upload',
    sourceUrl: () => '',
    verificationStatus: () => 'UNVERIFIED',
    isExteriorLandmark: () => true,
    viewAngle: () => 'front',
    headingDeg: () => null,
    indoorZone: () => false,
    videoTimestampSec: () => null,
    frameNumber: () => null,
    confidenceThreshold: () => 0.62,
    verified: () => false,
    uploadedByUid: () => 'system',
    createdAt: () => new Date(),
  },
  video_processing_jobs: {
    durationSec: () => 0,
    totalExtractedFrames: () => 0,
    selectedKeyframes: () => 0,
    detectedTurns: () => 0,
    reportJson: () => ({}),
    status: () => 'pending_review',
    uploadedByUid: () => 'system',
    createdAt: () => new Date(),
  },
  visual_route_sequences: {
    orderedStepsJson: () => [],
    verified: () => false,
    createdAt: () => new Date(),
  },
  navigation_history: {
    userId: () => null,
    startLocationId: () => null,
    endLocationId: () => null,
    distanceMeters: () => 0,
    durationSec: () => 0,
    status: () => 'in_progress',
    rerouteCount: () => 0,
    verifiedArrival: () => false,
    createdAt: () => new Date(),
  },
  navigation_events: {
    detectedLocationName: () => '',
    confidence: () => 0,
    details: () => '',
    createdAt: () => new Date(),
  },
};

function getState(): MemoryStoreState {
  if (!global._inMemoryDbState) {
    global._inMemoryDbState = { tables: new Map() };
  }
  return global._inMemoryDbState;
}

function getTableStore(tableName: string): TableStore {
  const state = getState();
  let store = state.tables.get(tableName);
  if (!store) {
    store = { nextId: 1, rows: [] };
    state.tables.set(tableName, store);
  }
  return store;
}

function buildSqlToJsMap(table: PgTable): Map<string, string> {
  const map = new Map<string, string>();
  const cols = getTableColumns(table);
  for (const [jsKey, col] of Object.entries(cols)) {
    map.set(col.name, jsKey);
  }
  return map;
}

function cloneValue(val: unknown): unknown {
  if (val instanceof Date) return new Date(val.getTime());
  if (Array.isArray(val)) return val.map(cloneValue);
  if (val && typeof val === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(val)) out[k] = cloneValue(v);
    return out;
  }
  return val;
}

function cloneRow(row: Row): Row {
  return cloneValue(row) as Row;
}

function splitTopLevelAnd(sqlText: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let inSingle = false;
  let inDouble = false;
  let start = 0;

  for (let i = 0; i < sqlText.length; i++) {
    const ch = sqlText[i];
    if (ch === "'" && !inDouble) inSingle = !inSingle;
    else if (ch === '"' && !inSingle) inDouble = !inDouble;
    else if (!inSingle && !inDouble) {
      if (ch === '(') depth++;
      else if (ch === ')') depth = Math.max(0, depth - 1);
      else if (depth === 0 && sqlText.slice(i, i + 5).toLowerCase() === ' and ') {
        parts.push(sqlText.slice(start, i).trim());
        start = i + 5;
        i += 4;
      }
    }
  }
  parts.push(sqlText.slice(start).trim());
  return parts;
}

function unwrapOuterParens(sqlText: string): string {
  let text = sqlText.trim();
  while (text.startsWith('(') && text.endsWith(')')) {
    let depth = 0;
    let balanced = true;
    for (let i = 0; i < text.length; i++) {
      if (text[i] === '(') depth++;
      else if (text[i] === ')') depth--;
      if (depth === 0 && i < text.length - 1) {
        balanced = false;
        break;
      }
    }
    if (!balanced) break;
    text = text.slice(1, -1).trim();
  }
  return text;
}

function evaluatePredicate(
  joinedRow: JoinedRow,
  expr: SQL | undefined,
  colMaps: Map<string, Map<string, string>>,
): boolean {
  if (!expr) return true;
  const compiled = dialect.sqlToQuery(expr);
  return evalSqlFragment(joinedRow, compiled.sql, compiled.params, colMaps);
}

function evalSqlFragment(
  joinedRow: JoinedRow,
  rawSql: string,
  params: unknown[],
  colMaps: Map<string, Map<string, string>>,
): boolean {
  const sqlText = unwrapOuterParens(rawSql);
  const parts = splitTopLevelAnd(sqlText);
  if (parts.length > 1) {
    return parts.every((p) => evalSqlFragment(joinedRow, p, params, colMaps));
  }

  const readCol = (table: string, sqlCol: string): unknown => {
    const row = joinedRow[table];
    if (!row) return undefined;
    const jsKey = colMaps.get(table)?.get(sqlCol) ?? sqlCol;
    return row[jsKey];
  };

  // Column = $N
  const paramEq = sqlText.match(/^"([^"]+)"\."([^"]+)"\s*=\s*\$(\d+)$/);
  if (paramEq) {
    const [, table, col, idxStr] = paramEq;
    const target = params[Number(idxStr) - 1];
    return readCol(table, col) === target;
  }

  // Column = Column (join predicate)
  const colEq = sqlText.match(/^"([^"]+)"\."([^"]+)"\s*=\s*"([^"]+)"\."([^"]+)"$/);
  if (colEq) {
    const [, lt, lc, rt, rc] = colEq;
    return readCol(lt, lc) === readCol(rt, rc);
  }

  // Unqualified Column = $N (fallback)
  const singleColEq = sqlText.match(/^"([^"]+)"\s*=\s*\$(\d+)$/);
  if (singleColEq) {
    const [, col, idxStr] = singleColEq;
    const target = params[Number(idxStr) - 1];
    const firstTable = Object.keys(joinedRow)[0];
    return firstTable ? readCol(firstTable, col) === target : false;
  }

  return true;
}

function compareValues(a: unknown, b: unknown): number {
  if (a === b) return 0;
  if (a == null) return -1;
  if (b == null) return 1;
  if (a instanceof Date && b instanceof Date) return a.getTime() - b.getTime();
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  return String(a).localeCompare(String(b));
}

function isPgColumn(expr: unknown): expr is PgColumn {
  return Boolean(
    expr &&
      typeof expr === 'object' &&
      'name' in expr &&
      'table' in expr &&
      typeof (expr as PgColumn).name === 'string',
  );
}

function applyOrderBy(
  rows: JoinedRow[],
  orderExprs: Array<SQL | PgColumn>,
  baseTable: string,
  colMaps: Map<string, Map<string, string>>,
): JoinedRow[] {
  if (orderExprs.length === 0) return rows;
  const parsed = orderExprs
    .map((expr) => {
      if (isPgColumn(expr)) {
        return { table: getTableName(expr.table), col: expr.name, dir: 'asc' };
      }
      const sqlQuery = dialect.sqlToQuery(expr);
      const match = sqlQuery.sql.trim().match(/^"([^"]+)"\."([^"]+)"(?:\s+(asc|desc))?$/i);
      if (match) {
        return { table: match[1], col: match[2], dir: (match[3] || 'asc').toLowerCase() };
      }
      const single = sqlQuery.sql.trim().match(/^"([^"]+)"(?:\s+(asc|desc))?$/i);
      if (single) {
        return { table: baseTable, col: single[1], dir: (single[2] || 'asc').toLowerCase() };
      }
      return null;
    })
    .filter((x): x is { table: string; col: string; dir: string } => x !== null);

  if (parsed.length === 0) return rows;
  return [...rows].sort((a, b) => {
    for (const rule of parsed) {
      const jsKey = colMaps.get(rule.table)?.get(rule.col) ?? rule.col;
      const cmp = compareValues(a[rule.table]?.[jsKey], b[rule.table]?.[jsKey]);
      if (cmp !== 0) return rule.dir === 'desc' ? -cmp : cmp;
    }
    return 0;
  });
}

function projectRow(
  joinedRow: JoinedRow,
  baseTable: string,
  shape: Record<string, PgColumn | SQL> | undefined,
  colMaps: Map<string, Map<string, string>>,
): Row {
  if (!shape) {
    return cloneRow(joinedRow[baseTable] ?? {});
  }
  const out: Row = {};
  for (const [alias, colExpr] of Object.entries(shape)) {
    if (isPgColumn(colExpr)) {
      const table = getTableName(colExpr.table);
      const jsKey = colMaps.get(table)?.get(colExpr.name) ?? colExpr.name;
      out[alias] = cloneValue(joinedRow[table]?.[jsKey]);
      continue;
    }
    const sqlStr = dialect.sqlToQuery(colExpr).sql.trim();
    const match = sqlStr.match(/^"([^"]+)"\."([^"]+)"$/);
    if (match) {
      const [, table, sqlCol] = match;
      const jsKey = colMaps.get(table)?.get(sqlCol) ?? sqlCol;
      out[alias] = cloneValue(joinedRow[table]?.[jsKey]);
    } else {
      out[alias] = cloneValue(joinedRow[baseTable]?.[alias]);
    }
  }
  return out;
}

function applyRowDefaults(tableName: string, values: Row): Row {
  const row: Row = {};
  const defaults = COLUMN_DEFAULTS[tableName] ?? {};
  for (const [k, factory] of Object.entries(defaults)) {
    row[k] = factory();
  }
  for (const [k, v] of Object.entries(values)) {
    if (v !== undefined) row[k] = cloneValue(v);
  }
  return row;
}

function handleCascadeDelete(tableName: string, deletedIds: Set<number>) {
  if (deletedIds.size === 0) return;

  if (tableName === 'campus_locations') {
    const pStore = getTableStore('pathways');
    pStore.rows = pStore.rows.filter(
      (r) => !deletedIds.has(Number(r['fromLocationId'])) && !deletedIds.has(Number(r['toLocationId'])),
    );
    const lStore = getTableStore('landmark_images');
    lStore.rows = lStore.rows.filter((r) => !deletedIds.has(Number(r['locationId'])));
    const vStore = getTableStore('visual_route_sequences');
    vStore.rows = vStore.rows.filter(
      (r) => !deletedIds.has(Number(r['startLocationId'])) && !deletedIds.has(Number(r['endLocationId'])),
    );
    const hStore = getTableStore('navigation_history');
    for (const r of hStore.rows) {
      if (deletedIds.has(Number(r['startLocationId']))) r['startLocationId'] = null;
      if (deletedIds.has(Number(r['endLocationId']))) r['endLocationId'] = null;
    }
  } else if (tableName === 'navigation_history') {
    const eStore = getTableStore('navigation_events');
    eStore.rows = eStore.rows.filter((r) => !deletedIds.has(Number(r['historyId'])));
  } else if (tableName === 'users') {
    const hStore = getTableStore('navigation_history');
    const removedHistIds = new Set<number>();
    hStore.rows = hStore.rows.filter((r) => {
      if (deletedIds.has(Number(r['userId']))) {
        removedHistIds.add(Number(r['id']));
        return false;
      }
      return true;
    });
    handleCascadeDelete('navigation_history', removedHistIds);
  }
}

class SelectBuilder {
  private shape?: Record<string, PgColumn | SQL>;
  private baseTable = '';
  private joins: Array<{ tableName: string; onExpr: SQL }> = [];
  private whereExpr?: SQL;
  private orderExprs: Array<SQL | PgColumn> = [];
  private limitCount?: number;
  private colMaps = new Map<string, Map<string, string>>();

  constructor(shape?: Record<string, PgColumn | SQL>) {
    this.shape = shape;
  }

  from(table: PgTable) {
    this.baseTable = getTableName(table);
    this.colMaps.set(this.baseTable, buildSqlToJsMap(table));
    return this;
  }

  innerJoin(table: PgTable, onExpr: SQL) {
    const tableName = getTableName(table);
    this.colMaps.set(tableName, buildSqlToJsMap(table));
    this.joins.push({ tableName, onExpr });
    return this;
  }

  where(expr: SQL | undefined) {
    this.whereExpr = expr;
    return this;
  }

  orderBy(...exprs: Array<SQL | PgColumn>) {
    this.orderExprs = exprs;
    return this;
  }

  limit(n: number) {
    this.limitCount = n;
    return this;
  }

  private execute(): Row[] {
    const baseStore = getTableStore(this.baseTable);
    let combined: JoinedRow[] = baseStore.rows.map((r) => ({ [this.baseTable]: r }));

    for (const join of this.joins) {
      const rightStore = getTableStore(join.tableName);
      const next: JoinedRow[] = [];
      for (const leftRow of combined) {
        for (const rightRow of rightStore.rows) {
          const candidate: JoinedRow = { ...leftRow, [join.tableName]: rightRow };
          if (evaluatePredicate(candidate, join.onExpr, this.colMaps)) {
            next.push(candidate);
          }
        }
      }
      combined = next;
    }

    const filtered = combined.filter((jr) => evaluatePredicate(jr, this.whereExpr, this.colMaps));
    const ordered = applyOrderBy(filtered, this.orderExprs, this.baseTable, this.colMaps);
    const sliced = typeof this.limitCount === 'number' ? ordered.slice(0, this.limitCount) : ordered;
    return sliced.map((jr) => projectRow(jr, this.baseTable, this.shape, this.colMaps));
  }

  then<TResult1 = Row[], TResult2 = never>(
    onfulfilled?: ((value: Row[]) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
  ): Promise<TResult1 | TResult2> {
    return Promise.resolve().then(() => this.execute()).then(onfulfilled, onrejected);
  }
}

class InsertBuilder {
  private tableName: string;
  private colMap: Map<string, string>;
  private pendingValues: Row[] = [];
  private conflictMode: 'error' | 'nothing' | 'update' = 'error';
  private conflictTarget?: string;
  private conflictSet?: Row;
  private returningShape?: Record<string, PgColumn | SQL>;
  private hasReturning = false;

  constructor(table: PgTable) {
    this.tableName = getTableName(table);
    this.colMap = buildSqlToJsMap(table);
  }

  values(input: Row | Row[]) {
    this.pendingValues = Array.isArray(input) ? input : [input];
    return this;
  }

  onConflictDoNothing() {
    this.conflictMode = 'nothing';
    return this;
  }

  onConflictDoUpdate(config: { target: PgColumn; set: Row }) {
    this.conflictMode = 'update';
    this.conflictTarget = this.colMap.get(config.target.name) ?? config.target.name;
    this.conflictSet = config.set;
    return this;
  }

  returning(shape?: Record<string, PgColumn | SQL>) {
    this.hasReturning = true;
    this.returningShape = shape;
    return this;
  }

  private execute(): Row[] {
    const store = getTableStore(this.tableName);
    const uniqueCols = UNIQUE_KEYS[this.tableName] ?? [];
    const results: Row[] = [];

    for (const raw of this.pendingValues) {
      const prepared = applyRowDefaults(this.tableName, raw);
      const conflictRow = store.rows.find((existing) =>
        uniqueCols.some((uCol) => prepared[uCol] !== undefined && existing[uCol] === prepared[uCol]),
      );

      if (conflictRow) {
        if (this.conflictMode === 'nothing') continue;
        if (this.conflictMode === 'update' && this.conflictSet) {
          for (const [k, v] of Object.entries(this.conflictSet)) {
            if (v !== undefined) conflictRow[k] = cloneValue(v);
          }
          results.push(cloneRow(conflictRow));
          continue;
        }
        if (this.conflictTarget && this.conflictSet) {
          for (const [k, v] of Object.entries(this.conflictSet)) {
            if (v !== undefined) conflictRow[k] = cloneValue(v);
          }
          results.push(cloneRow(conflictRow));
          continue;
        }
        throw new Error(`Duplicate key in ${this.tableName}`);
      }

      if (prepared['id'] === undefined) {
        prepared['id'] = store.nextId++;
      } else {
        const numericId = Number(prepared['id']);
        if (Number.isFinite(numericId) && numericId >= store.nextId) {
          store.nextId = numericId + 1;
        }
      }

      store.rows.push(prepared);
      results.push(cloneRow(prepared));
    }

    if (!this.hasReturning) return [];
    const maps = new Map([[this.tableName, this.colMap]]);
    return results.map((r) => projectRow({ [this.tableName]: r }, this.tableName, this.returningShape, maps));
  }

  then<TResult1 = Row[], TResult2 = never>(
    onfulfilled?: ((value: Row[]) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
  ): Promise<TResult1 | TResult2> {
    return Promise.resolve().then(() => this.execute()).then(onfulfilled, onrejected);
  }
}

class UpdateBuilder {
  private tableName: string;
  private colMap: Map<string, string>;
  private updates: Row = {};
  private whereExpr?: SQL;
  private hasReturning = false;
  private returningShape?: Record<string, PgColumn | SQL>;

  constructor(table: PgTable) {
    this.tableName = getTableName(table);
    this.colMap = buildSqlToJsMap(table);
  }

  set(values: Row) {
    this.updates = values;
    return this;
  }

  where(expr: SQL | undefined) {
    this.whereExpr = expr;
    return this;
  }

  returning(shape?: Record<string, PgColumn | SQL>) {
    this.hasReturning = true;
    this.returningShape = shape;
    return this;
  }

  private execute(): Row[] {
    const store = getTableStore(this.tableName);
    const maps = new Map([[this.tableName, this.colMap]]);
    const updated: Row[] = [];

    for (const row of store.rows) {
      if (evaluatePredicate({ [this.tableName]: row }, this.whereExpr, maps)) {
        for (const [k, v] of Object.entries(this.updates)) {
          if (v !== undefined) row[k] = cloneValue(v);
        }
        updated.push(cloneRow(row));
      }
    }

    if (!this.hasReturning) return [];
    return updated.map((r) => projectRow({ [this.tableName]: r }, this.tableName, this.returningShape, maps));
  }

  then<TResult1 = Row[], TResult2 = never>(
    onfulfilled?: ((value: Row[]) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
  ): Promise<TResult1 | TResult2> {
    return Promise.resolve().then(() => this.execute()).then(onfulfilled, onrejected);
  }
}

class DeleteBuilder {
  private tableName: string;
  private colMap: Map<string, string>;
  private whereExpr?: SQL;

  constructor(table: PgTable) {
    this.tableName = getTableName(table);
    this.colMap = buildSqlToJsMap(table);
  }

  where(expr: SQL | undefined) {
    this.whereExpr = expr;
    return this;
  }

  private execute(): Row[] {
    const store = getTableStore(this.tableName);
    const maps = new Map([[this.tableName, this.colMap]]);
    const removedIds = new Set<number>();

    store.rows = store.rows.filter((row) => {
      const shouldDelete = evaluatePredicate({ [this.tableName]: row }, this.whereExpr, maps);
      if (shouldDelete && typeof row['id'] === 'number') {
        removedIds.add(row['id']);
      }
      return !shouldDelete;
    });

    handleCascadeDelete(this.tableName, removedIds);
    return [];
  }

  then<TResult1 = Row[], TResult2 = never>(
    onfulfilled?: ((value: Row[]) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
  ): Promise<TResult1 | TResult2> {
    return Promise.resolve().then(() => this.execute()).then(onfulfilled, onrejected);
  }
}

export function createInMemoryDb() {
  return {
    select: (shape?: Record<string, PgColumn | SQL>) => new SelectBuilder(shape),
    insert: (table: PgTable) => new InsertBuilder(table),
    update: (table: PgTable) => new UpdateBuilder(table),
    delete: (table: PgTable) => new DeleteBuilder(table),
  };
}
