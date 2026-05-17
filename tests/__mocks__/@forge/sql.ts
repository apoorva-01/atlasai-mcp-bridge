const sql = jest.fn();
(sql as any).executeRaw = jest.fn();
export default sql;
