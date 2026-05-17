export default {
  asApp: () => ({
    requestJira: jest.fn(),
    requestConfluence: jest.fn()
  }),
  asUser: () => ({
    requestJira: jest.fn(),
    requestConfluence: jest.fn()
  }),
  route: (strings: TemplateStringsArray, ...values: any[]) =>
    strings.reduce((acc, s, i) => acc + s + (values[i] ?? ''), '')
};
