const tables = new Map<string, any[]>();

function getTable(name: string): any[] {
  if (!tables.has(name)) tables.set(name, []);
  return tables.get(name)!;
}

type InsertSlot = { col: string; literal?: any };
type Plan =
  | { kind: 'insert'; table: string; slots: InsertSlot[] }
  | { kind: 'select'; table: string; whereCols: string[] }
  | { kind: 'update'; table: string; setCols: string[]; whereCols: string[] }
  | { kind: 'noop' };

function planFor(query: string): Plan {
  const q = query.replace(/\s+/g, ' ').trim();

  const ins = /^INSERT\s+INTO\s+(\w+)\s*\(([^)]+)\)\s*VALUES\s*\(([^)]+)\)/i.exec(q);
  if (ins) {
    const table = ins[1];
    const cols = ins[2].split(',').map((s) => s.trim());
    const vals = ins[3].split(',').map((s) => s.trim());
    const slots: InsertSlot[] = cols.map((col, i) => {
      const v = vals[i];
      if (v === '?') return { col };
      if (/^\d+$/.test(v)) return { col, literal: Number(v) };
      if (/^'.*'$/.test(v)) return { col, literal: v.slice(1, -1) };
      if (/^(true|false)$/i.test(v)) return { col, literal: v.toLowerCase() === 'true' };
      return { col, literal: v };
    });
    return { kind: 'insert', table, slots };
  }

  const sel = /^SELECT\s+.+?\s+FROM\s+(\w+)(?:\s+WHERE\s+(.+))?$/i.exec(q);
  if (sel) {
    const table = sel[1];
    const whereCols: string[] = [];
    if (sel[2]) {
      const parts = sel[2].split(/\s+AND\s+/i);
      for (const p of parts) {
        const m = /^(\w+)\s*=\s*\?/.exec(p.trim());
        if (m) whereCols.push(m[1]);
      }
    }
    return { kind: 'select', table, whereCols };
  }

  const upd = /^UPDATE\s+(\w+)\s+SET\s+(.+?)\s+WHERE\s+(.+)$/i.exec(q);
  if (upd) {
    const table = upd[1];
    const setCols: string[] = [];
    for (const seg of upd[2].split(',')) {
      const m = /^\s*(\w+)\s*=\s*(\?|\d+|'[^']*')/.exec(seg);
      if (m) setCols.push(m[1] + (m[2] === '?' ? '' : `=${m[2]}`));
    }
    const whereCols: string[] = [];
    for (const p of upd[3].split(/\s+AND\s+/i)) {
      const m = /^(\w+)\s*=\s*\?/.exec(p.trim());
      if (m) whereCols.push(m[1]);
    }
    return { kind: 'update', table, setCols, whereCols };
  }

  return { kind: 'noop' };
}

function makePrepared(plan: Plan) {
  let params: any[] = [];
  const prepared: any = {
    bindParams(...args: any[]) {
      params = args;
      return prepared;
    },
    async execute() {
      if (plan.kind === 'insert') {
        const row: any = {};
        let pi = 0;
        for (const slot of plan.slots) {
          if (slot.literal !== undefined) row[slot.col] = slot.literal;
          else {
            row[slot.col] = params[pi];
            pi++;
          }
        }
        const rows = getTable(plan.table);
        const pk = row.id;
        if (pk !== undefined) {
          const existing = rows.findIndex((r) => r.id === pk);
          if (existing >= 0) rows[existing] = row;
          else rows.push(row);
        } else {
          rows.push(row);
        }
        return { rows: [] };
      }
      if (plan.kind === 'select') {
        const rows = getTable(plan.table);
        const matched = rows.filter((r) =>
          plan.whereCols.every((c, i) => r[c] === params[i]),
        );
        return { rows: matched };
      }
      if (plan.kind === 'update') {
        const rows = getTable(plan.table);
        const setLiterals: Array<[string, any]> = [];
        const setParamCols: string[] = [];
        for (const entry of plan.setCols) {
          const eq = entry.indexOf('=');
          if (eq === -1) {
            setParamCols.push(entry);
          } else {
            const col = entry.slice(0, eq);
            let raw = entry.slice(eq + 1);
            let val: any = raw;
            if (/^\d+$/.test(raw)) val = Number(raw);
            else if (/^'.*'$/.test(raw)) val = raw.slice(1, -1);
            setLiterals.push([col, val]);
          }
        }
        const paramSetValues = params.slice(0, setParamCols.length);
        const whereParams = params.slice(setParamCols.length);
        for (const r of rows) {
          const matches = plan.whereCols.every((c, i) => r[c] === whereParams[i]);
          if (!matches) continue;
          setParamCols.forEach((c, i) => {
            r[c] = paramSetValues[i];
          });
          for (const [c, v] of setLiterals) r[c] = v;
        }
        return { rows: [] };
      }
      return { rows: [] };
    },
  };
  return prepared;
}

const sql: any = {
  prepare: jest.fn((query: string) => makePrepared(planFor(query))),
  executeRaw: jest.fn(async () => ({ rows: [] })),
  __reset: () => {
    tables.clear();
  },
};

const migrationRunner: any = {
  enqueue: jest.fn().mockReturnThis(),
  run: jest.fn().mockResolvedValue([]),
};

export { sql, migrationRunner };
export default sql;
