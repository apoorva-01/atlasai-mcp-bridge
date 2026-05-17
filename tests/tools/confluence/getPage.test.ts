import api from '@forge/api';
import { confluenceGetPage, confluenceGetPageTool } from '../../../src/tools/confluence/getPage';

describe('confluence_get_page', () => {
  const user = { id: 'u', installationId: 'i', plan: 'free' as const, teamId: null, scopes: null };
  beforeEach(() => jest.clearAllMocks());

  test('tool descriptor', () => {
    expect(confluenceGetPageTool.name).toBe('confluence_get_page');
    expect(confluenceGetPageTool.inputSchema.required).toEqual(['pageId']);
  });

  test('fetches page with body-format=storage and renders text', async () => {
    const mockRequest = jest.fn().mockResolvedValue({
      json: () => Promise.resolve({
        id: '123',
        title: 'Onboarding',
        spaceId: 'sp1',
        version: { number: 4, authorId: 'alice' },
        body: { storage: { value: '<p>Hello <b>world</b></p>' } }
      })
    });
    (api.asApp as jest.Mock).mockReturnValue({ requestConfluence: mockRequest });

    const result = await confluenceGetPage({ pageId: '123' }, user);

    expect(mockRequest.mock.calls[0][0]).toContain('/wiki/api/v2/pages/123');
    expect(mockRequest.mock.calls[0][0]).toContain('body-format=storage');
    expect(result.content[0].text).toContain('Onboarding');
    expect(result.content[0].text).toContain('Hello world');
    expect(result.content[0].text).not.toContain('<b>');
  });

  test('returns isError when page not found', async () => {
    const mockRequest = jest.fn().mockResolvedValue({
      json: () => Promise.resolve({ errors: [{ title: 'Not Found' }] })
    });
    (api.asApp as jest.Mock).mockReturnValue({ requestConfluence: mockRequest });

    const result = await confluenceGetPage({ pageId: 'nope' }, user);
    expect(result.isError).toBe(true);
  });
});
