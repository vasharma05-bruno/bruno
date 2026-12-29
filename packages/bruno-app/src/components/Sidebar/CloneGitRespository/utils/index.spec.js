import * as platformUtils from 'utils/common/platform';
import { getCollectionPathsInFolder } from './index';

jest.mock('utils/common/platform', () => ({
  ...jest.requireActual('utils/common/platform'),
  isWindowsOS: jest.fn()
}));

const collectionsAt = (...pathnames) => pathnames.map((pathname) => ({ pathname, name: pathname }));

describe('getCollectionPathsInFolder', () => {
  beforeEach(() => {
    platformUtils.isWindowsOS.mockReturnValue(false);
  });

  it('gives the collections at or under the folder', () => {
    const collections = collectionsAt(
      '/repos/api/collections/api',
      '/repos/api/collections/api/orders',
      '/repos/api/collections/apiv2',
      '/repos/api/collections/web'
    );

    expect(getCollectionPathsInFolder(collections, '/repos/api/collections/api')).toEqual([
      '/repos/api/collections/api',
      '/repos/api/collections/api/orders'
    ]);
  });

  it('matches a folder given with a trailing slash', () => {
    const collections = collectionsAt('/repos/api/orders', '/repos/api/billing');

    expect(getCollectionPathsInFolder(collections, '/repos/api/orders/')).toEqual(['/repos/api/orders']);
  });

  it('gives nothing when no collection is in the folder', () => {
    const collections = collectionsAt('/repos/api/orders');

    expect(getCollectionPathsInFolder(collections, '/repos/api/billing')).toEqual([]);
  });

  it('compares Windows paths by key and returns the scanned pathnames unchanged', () => {
    platformUtils.isWindowsOS.mockReturnValue(true);
    const collections = collectionsAt('C:\\Repos\\API\\Collections\\Orders', 'C:\\Repos\\API\\Billing');

    expect(getCollectionPathsInFolder(collections, 'c:/repos/api/collections')).toEqual(['C:\\Repos\\API\\Collections\\Orders']);
  });
});
