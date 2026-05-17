const api = {
  asApp: jest.fn(() => ({
    requestJira: jest.fn(),
    requestConfluence: jest.fn()
  })),
  asUser: jest.fn(() => ({
    requestJira: jest.fn(),
    requestConfluence: jest.fn()
  }))
};

export const route = (strings: TemplateStringsArray, ...values: any[]) =>
  strings.reduce((acc, s, i) => acc + s + (values[i] ?? ''), '');

export default api;
