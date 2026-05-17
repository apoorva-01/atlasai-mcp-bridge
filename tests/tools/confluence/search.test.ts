import api from '@forge/api';
import { confluenceSearch, confluenceSearchTool } from '../../../src/tools/confluence/search';

describe('confluence_search', () => {
  const user = { id: 'u', installationId: 'i', plan: 'free' as const };
  beforeEach(() => jest.clearAllMocks());

  test('tool descriptor', () => {
    expect(confluenceSearchTool.name).toBe('confluence_search');
    expect(confluenceSearchTool.inputSchema.required).toEqual(['query']);
  });

  test('builds CQL with text and type=page filter', async () => {
    const mockRequest = jest.fn().mockResolvedValue({
      json: () => Promise.resolve({ results: [
        {
          title: 'Onboarding',
          space: { name: 'Engineering' },
          history: { lastUpdated: { when: '2026-05-01T00:00:00Z', by: { displayName: 'Alice' } } },
          excerpt: 'VPN setup instructions...'
        }
      ]})
    });
    (api.asApp as jest.Mock).mockReturnValue({ requestConfluence: mockRequest });

    const result = await confluenceSearch({ query: 'VPN setup' }, user);

    const url = mockRequest.mock.calls[0][0];
    expect(decodeURIComponent(url)).toContain('text~"VPN setup"');
    expect(decodeURIComponent(url)).toContain('AND type=page');
    expect(result.content[0].text).toContain('Onboarding');
    expect(result.content[0].text).toContain('Engineering');
  });

  test('returns "No pages found" on empty results', async () => {
    const mockRequest = jest.fn().mockResolvedValue({
      json: () => Promise.resolve({ results: [] })
    });
    (api.asApp as jest.Mock).mockReturnValue({ requestConfluence: mockRequest });

    const result = await confluenceSearch({ query: 'x' }, user);
    expect(result.content[0].text).toContain('No pages found');
  });

  test('escapes backslashes in CQL', async () => {
    const mockRequest = jest.fn().mockResolvedValue({
      json: () => Promise.resolve({ results: [] })
    });
    (api.asApp as jest.Mock).mockReturnValue({ requestConfluence: mockRequest });

    await confluenceSearch({ query: 'a\\b' }, user);
    const url = decodeURIComponent(mockRequest.mock.calls[0][0]);
    expect(url).toContain('text~"a\\\\b"');
  });
});
