const sql: any = {
  prepare: jest.fn(() => ({
    bindParams: jest.fn().mockReturnThis(),
    execute: jest.fn().mockResolvedValue({ rows: [] })
  })),
  executeRaw: jest.fn().mockResolvedValue({ rows: [] })
};

const migrationRunner: any = {
  enqueue: jest.fn().mockReturnThis(),
  run: jest.fn().mockResolvedValue([])
};

export { sql, migrationRunner };
export default sql;
