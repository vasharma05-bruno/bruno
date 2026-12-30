import { OPEN_COLLECTION_PAGE } from 'utils/common/constants';
import {
  selectFolderListForPage,
  selectIsOnFolderSearchOrigin,
  selectMyComputerCollections,
  selectPageParams,
  selectSearchWholeComputer
} from './selectors';

const api = { path: '/work/api', name: 'API', mtime: 1700000000000, locationId: '/work' };
const billing = { path: '/work/billing', name: 'Billing', mtime: 1700000001000, locationId: '/work' };
const orders = { path: '/shop/orders', name: 'Orders', mtime: 1700000002000, locationId: '/shop' };
const notes = { path: '/elsewhere/notes', name: 'Notes', mtime: 1700000003000, locationId: 'recents' };

const stateWith = (previousCollections, collections) => ({
  openCollectionModal: { myComputer: { previousCollections, collections } }
});

describe('selectMyComputerCollections', () => {
  it('lists the rows of the last and the current scan once each, sorted by full path', () => {
    const apiFromCurrentScan = { ...api, name: 'Public API' };

    expect(selectMyComputerCollections(stateWith([billing, api, notes], [orders, apiFromCurrentScan])))
      .toEqual([notes, orders, apiFromCurrentScan, billing]);
  });

  it('returns the same list while the rows stay the same', () => {
    const previousCollections = [billing];
    const collections = [api];

    const first = selectMyComputerCollections(stateWith(previousCollections, collections));

    expect(selectMyComputerCollections(stateWith(previousCollections, collections))).toBe(first);
    expect(selectMyComputerCollections(stateWith(previousCollections, [api, orders]))).not.toBe(first);
  });

  it('sorts without touching the rows in the state', () => {
    const previousCollections = Object.freeze([billing, api]);
    const collections = Object.freeze([orders]);

    expect(selectMyComputerCollections(stateWith(previousCollections, collections))).toEqual([orders, api, billing]);
    expect(previousCollections).toEqual([billing, api]);
    expect(collections).toEqual([orders]);
  });
});

describe('selectSearchWholeComputer', () => {
  it.each([
    [true, { openCollection: { searchWholeComputer: true } }],
    [false, { openCollection: { searchWholeComputer: false } }],
    [false, { openCollection: { searchWholeComputer: 'yes' } }],
    [false, { openCollection: { searchFolders: ['/work'] } }],
    [false, {}]
  ])('is %s for the preferences %j', (expected, preferences) => {
    expect(selectSearchWholeComputer({ app: { preferences } })).toBe(expected);
  });
});

describe('selectFolderListForPage', () => {
  const listResult = { id: 'search-1', type: 'list', collections: [api], folders: ['/work'], preselect: [], note: null };
  const messageResult = { id: 'search-2', type: 'message', note: { tone: 'info', text: 'notes isn’t a Bruno collection.' } };
  const folderState = (page, result) => ({
    openCollectionModal: { chooseFolder: { origin: { page, filePath: null }, result } }
  });

  it('gives the found list to the page the search ran from', () => {
    expect(selectFolderListForPage(folderState(OPEN_COLLECTION_PAGE.CHOOSE_FOLDER, listResult), OPEN_COLLECTION_PAGE.CHOOSE_FOLDER)).toBe(listResult);
    expect(selectFolderListForPage(folderState(OPEN_COLLECTION_PAGE.IMPORT, listResult), OPEN_COLLECTION_PAGE.IMPORT)).toBe(listResult);
  });

  it('gives no list to any other page', () => {
    expect(selectFolderListForPage(folderState(OPEN_COLLECTION_PAGE.IMPORT, listResult), OPEN_COLLECTION_PAGE.CHOOSE_FOLDER)).toBeNull();
    expect(selectFolderListForPage(folderState(OPEN_COLLECTION_PAGE.CHOOSE_FOLDER, listResult), OPEN_COLLECTION_PAGE.IMPORT)).toBeNull();
  });

  it.each([
    ['a message', messageResult],
    ['no result', null]
  ])('gives no list when the search left %s', (_name, result) => {
    expect(selectFolderListForPage(folderState(OPEN_COLLECTION_PAGE.CHOOSE_FOLDER, result), OPEN_COLLECTION_PAGE.CHOOSE_FOLDER)).toBeNull();
  });
});

describe('selectIsOnFolderSearchOrigin', () => {
  const pageState = (page, originPage) => ({
    openCollectionModal: { page, chooseFolder: { origin: { page: originPage, filePath: null } } }
  });

  it('is true on the page the search ran from', () => {
    expect(selectIsOnFolderSearchOrigin(pageState(OPEN_COLLECTION_PAGE.CHOOSE_FOLDER, OPEN_COLLECTION_PAGE.CHOOSE_FOLDER))).toBe(true);
    expect(selectIsOnFolderSearchOrigin(pageState(OPEN_COLLECTION_PAGE.IMPORT, OPEN_COLLECTION_PAGE.IMPORT))).toBe(true);
  });

  it('is false on any other page', () => {
    expect(selectIsOnFolderSearchOrigin(pageState(OPEN_COLLECTION_PAGE.IMPORT, OPEN_COLLECTION_PAGE.CHOOSE_FOLDER))).toBe(false);
    expect(selectIsOnFolderSearchOrigin(pageState(OPEN_COLLECTION_PAGE.CHOOSE_FOLDER, OPEN_COLLECTION_PAGE.IMPORT))).toBe(false);
  });
});

describe('selectPageParams', () => {
  const request = { key: 'request-1', params: { tabId: 'git-url', url: 'https://github.com/acme/api' } };
  const paramsState = (pageParams) => ({ openCollectionModal: { pageParams } });

  it('gives the request stored for the page', () => {
    expect(selectPageParams(paramsState({ [OPEN_COLLECTION_PAGE.GIT]: request }), OPEN_COLLECTION_PAGE.GIT)).toBe(request);
  });

  it('gives null for a page with no request', () => {
    expect(selectPageParams(paramsState({ [OPEN_COLLECTION_PAGE.GIT]: request }), OPEN_COLLECTION_PAGE.IMPORT)).toBeNull();
  });
});
