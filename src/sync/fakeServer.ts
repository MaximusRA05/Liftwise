import { MAX_PULL, type SyncRequest, type SyncResponse } from './protocol';

interface Entry {
  tbl: string;
  id: string;
  updatedAt: number;
  deletedAt: number | null;
  data: Record<string, unknown> | null;
  rev: number;
}

/** Test-only in-memory server with the same last-write-wins rules as server/src/sync. */
export class FakeServer {
  rev = 0;
  requests: SyncRequest[] = [];
  private entries = new Map<string, Entry>();
  constructor(private pageSize: number = MAX_PULL) {}

  handle = async (req: SyncRequest): Promise<SyncResponse> => {
    this.requests.push(JSON.parse(JSON.stringify(req)));
    for (const row of req.rows) {
      const key = `${row.tbl}|${row.id}`;
      const cur = this.entries.get(key);
      if (!cur || row.updatedAt >= Math.max(cur.updatedAt, cur.deletedAt ?? 0)) {
        this.entries.set(key, {
          tbl: row.tbl,
          id: row.id,
          updatedAt: row.updatedAt,
          deletedAt: null,
          data: JSON.parse(JSON.stringify(row.data)),
          rev: ++this.rev,
        });
      }
    }
    for (const del of req.deletes) {
      const key = `${del.tbl}|${del.id}`;
      const cur = this.entries.get(key);
      if (!cur || del.deletedAt >= cur.updatedAt) {
        this.entries.set(key, {
          tbl: del.tbl,
          id: del.id,
          updatedAt: cur?.updatedAt ?? 0,
          deletedAt: del.deletedAt,
          data: null,
          rev: ++this.rev,
        });
      }
    }
    const newer = [...this.entries.values()].filter((e) => e.rev > req.since).sort((a, b) => a.rev - b.rev);
    const page = newer.slice(0, this.pageSize);
    return {
      rev: page.length ? page[page.length - 1].rev : req.since,
      more: newer.length > page.length,
      rows: page
        .filter((e) => e.data)
        .map((e) => ({ tbl: e.tbl as never, id: e.id, updatedAt: e.updatedAt, data: JSON.parse(JSON.stringify(e.data)) })),
      deletes: page
        .filter((e) => e.deletedAt !== null)
        .map((e) => ({ tbl: e.tbl as never, id: e.id, deletedAt: e.deletedAt as number })),
    };
  };
}
