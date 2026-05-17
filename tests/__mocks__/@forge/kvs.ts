const store = new Map<string, any>();

export const kvs = {
  get: jest.fn(async (k: string) => (store.has(k) ? store.get(k) : null)),
  set: jest.fn(async (k: string, v: any) => {
    store.set(k, v);
  }),
  delete: jest.fn(async (k: string) => {
    store.delete(k);
  }),
  getMany: jest.fn(async (keys: string[]) =>
    keys.map((k) => (store.has(k) ? store.get(k) : null)),
  ),
  __reset: () => {
    store.clear();
  },
};
