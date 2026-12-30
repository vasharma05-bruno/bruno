jest.mock('nanoid', () => ({
  customAlphabet: () => () => 'mock-uid'
}));

import '@testing-library/jest-dom';
import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { Provider } from 'react-redux';
import { configureStore } from '@reduxjs/toolkit';
import { ThemeProvider } from 'styled-components';
import themes from 'themes/index';
import { cloneGitRepository } from 'providers/ReduxStore/slices/collections/actions';
import CloneGitRepository from './index';

const mockListBranches = (url) => window.ipcRenderer.invoke('renderer:list-remote-branches-for-url', { url });

jest.mock('providers/ReduxStore/slices/collections/actions', () => ({
  browseDirectory: jest.fn(),
  cloneGitRepository: jest.fn(),
  fetchBranchesForRepositoryUrl: (url) => () => mockListBranches(url),
  findCollectionsInClonedRepository: jest.requireActual('providers/ReduxStore/slices/collections/actions')
    .findCollectionsInClonedRepository,
  openMultipleCollections: jest.fn()
}));

const COLLECTION_SEARCH_CHANNEL = 'renderer:collection-search:find-in-folders';

const API_URL = 'https://github.com/acme/api.git';

const appReducer = (
  state = {
    gitVersion: '2.40.0',
    gitOperationProgress: {},
    preferences: { general: { defaultLocation: '/home/user/collections' } }
  }
) => state;

const createStore = () =>
  configureStore({
    reducer: {
      app: appReducer,
      workspaces: () => ({ workspaces: [], activeWorkspaceUid: null })
    }
  });

const typeUrl = (url) => fireEvent.change(screen.getByLabelText('Repository URL'), { target: { value: url } });

const renderFlow = ({ url, ...props } = {}, store = createStore()) => {
  const view = render(
    <Provider store={store}>
      <ThemeProvider theme={themes.light}>
        <CloneGitRepository onClose={jest.fn()} onFinish={jest.fn()} variant="inline" {...props} />
      </ThemeProvider>
    </Provider>
  );
  if (url) {
    typeUrl(url);
  }
  return view;
};

const advance = (ms) => act(async () => {
  jest.advanceTimersByTime(ms);
});

const branchListCalls = () =>
  window.ipcRenderer.invoke.mock.calls.filter(([channel]) => channel === 'renderer:list-remote-branches-for-url');

describe('CloneGitRepository initialUrl', () => {
  beforeAll(() => {
    window.HTMLElement.prototype.scrollIntoView = jest.fn();
  });

  beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
    window.ipcRenderer = {
      invoke: jest.fn((channel) =>
        channel === COLLECTION_SEARCH_CHANNEL
          ? Promise.resolve({ folders: [], collections: [], brokenCollectionPaths: [], unreadableFolderCount: 0, stoppedEarly: false })
          : Promise.resolve({ branches: ['main', 'dev'], defaultBranch: 'main' }))
    };
  });

  afterEach(() => {
    jest.restoreAllMocks();
    jest.useRealTimers();
    delete window.ipcRenderer;
  });

  it('fills an editable URL from initialUrl and lists its branches right away', async () => {
    renderFlow({ initialUrl: API_URL });

    const input = screen.getByLabelText('Repository URL');
    expect(input).toHaveValue(API_URL);
    expect(input).not.toHaveAttribute('readonly');
    expect(input).not.toBeDisabled();

    await advance(0);
    expect(branchListCalls()).toEqual([['renderer:list-remote-branches-for-url', { url: API_URL }]]);

    typeUrl('https://gitlab.com/acme/other.git');
    expect(input).toHaveValue('https://gitlab.com/acme/other.git');
  });

  it('does not list branches on its own for an initialUrl with a token in it', async () => {
    renderFlow({ initialUrl: 'https://user:token@gitlab.com/acme/api.git' });

    expect(screen.getByLabelText('Repository URL')).toHaveValue('https://user:token@gitlab.com/acme/api.git');
    await advance(1000);
    expect(branchListCalls()).toHaveLength(0);
  });

  it('keeps the locked repository URL when initialUrl is also given', () => {
    renderFlow({ initialUrl: 'https://gitlab.com/acme/other.git', collectionRepositoryUrl: API_URL });

    expect(screen.getByText(API_URL)).toBeInTheDocument();
    expect(screen.queryByLabelText('Repository URL')).not.toBeInTheDocument();
    expect(screen.queryByText('https://gitlab.com/acme/other.git')).not.toBeInTheDocument();
  });

  it('starts empty without initialUrl', async () => {
    renderFlow();

    expect(screen.getByLabelText('Repository URL')).toHaveValue('');
    await advance(1000);
    expect(branchListCalls()).toHaveLength(0);
  });
});

describe('CloneGitRepository initialRefPath', () => {
  const LINK_URL = 'https://github.com/acme/api';
  const CLONED_PATH = '/home/user/collections/api';
  let branchListing;
  let collectionSearchResult;

  const branchSelect = () => screen.getByTestId('clone-git-repository-branch-select');
  const folderHint = () => screen.queryByTestId('clone-git-repository-folder-hint');
  const listBranches = () => advance(0);
  const clone = () => act(async () => {
    fireEvent.click(screen.getByTestId('clone-git-inline-confirm'));
  });
  const collectionsAt = (...relativePaths) => relativePaths.map((relativePath) => ({ name: relativePath, path: `${CLONED_PATH}/${relativePath}` }));

  beforeAll(() => {
    window.HTMLElement.prototype.scrollIntoView = jest.fn();
  });

  beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
    branchListing = Promise.resolve({ branches: ['main', 'feature/login'], defaultBranch: 'main' });
    collectionSearchResult = { folders: [], collections: [], brokenCollectionPaths: [], unreadableFolderCount: 0, stoppedEarly: false };
    cloneGitRepository.mockImplementation(() => () => Promise.resolve());
    window.ipcRenderer = {
      invoke: jest.fn((channel) => (channel === COLLECTION_SEARCH_CHANNEL ? Promise.resolve(collectionSearchResult) : branchListing))
    };
  });

  afterEach(() => {
    jest.restoreAllMocks();
    jest.useRealTimers();
    delete window.ipcRenderer;
  });

  it.each([
    [['main', 'feature/login'], 'feature/login', 'collections/api'],
    [['main', 'feature'], 'feature', 'login/collections/api']
  ])('with branches %p, picks %s and the folder %s from the link', async (branches, branch, folderPath) => {
    branchListing = Promise.resolve({ branches, defaultBranch: 'main' });
    renderFlow({ initialUrl: LINK_URL, initialRefPath: 'feature/login/collections/api' });

    await listBranches();

    expect(branchSelect()).toHaveTextContent(branch);
    expect(folderHint()).toHaveTextContent(`Collections in ${folderPath} will be selected after cloning.`);
  });

  it('shows the default until the branches are listed, then picks the link\'s branch', async () => {
    let finishListing;
    branchListing = new Promise((resolve) => {
      finishListing = resolve;
    });
    renderFlow({ initialUrl: LINK_URL, initialRefPath: 'feature/login/collections/api' });

    expect(branchSelect()).toHaveTextContent('Loading branches...');
    expect(folderHint()).toBeNull();

    await act(async () => {
      finishListing({ branches: ['main', 'feature/login'], defaultBranch: 'main' });
    });

    expect(branchSelect()).toHaveTextContent('feature/login');
    expect(folderHint()).toHaveTextContent('Collections in collections/api will be selected after cloning.');
  });

  it('clones the link\'s branch and selects the collections at or under its folder after the scan', async () => {
    collectionSearchResult.collections = collectionsAt('collections/api', 'collections/api/orders', 'collections/web');
    renderFlow({ initialUrl: LINK_URL, initialRefPath: 'feature/login/collections/api' });
    await listBranches();

    await clone();

    expect(cloneGitRepository).toHaveBeenCalledWith(expect.objectContaining({ url: LINK_URL, branch: 'feature/login' }));
    expect(screen.getByText('collections/web')).toBeInTheDocument();
    expect(screen.getByTestId('clone-git-selected-count')).toHaveTextContent('2 of 3 selected');
  });

  it('selects the collection of a linked opencollection.yml or bruno.json after the scan', async () => {
    collectionSearchResult.collections = collectionsAt('billing', 'orders');
    renderFlow({ initialUrl: LINK_URL, initialRefPath: 'main/orders' });
    await listBranches();

    await clone();

    expect(cloneGitRepository).toHaveBeenCalledWith(expect.objectContaining({ branch: 'main' }));
    expect(screen.getByTestId('clone-git-selected-count')).toHaveTextContent('1 of 2 selected');
  });

  it('selects the root collection of a linked root-level bruno.json after the scan', async () => {
    collectionSearchResult.collections = [{ name: 'api', path: CLONED_PATH }];
    renderFlow({ initialUrl: LINK_URL, initialRefPath: 'main' });
    await listBranches();

    expect(folderHint()).toHaveTextContent('Collections in the repository root will be selected after cloning.');

    await clone();

    expect(cloneGitRepository).toHaveBeenCalledWith(expect.objectContaining({ branch: 'main' }));
    expect(screen.getByTestId('clone-git-selected-count')).toHaveTextContent('1 of 1 selected');
  });

  it('selects every collection for a link to a branch with no folder', async () => {
    collectionSearchResult.collections = collectionsAt('billing', 'orders/api');
    renderFlow({ initialUrl: LINK_URL, initialRefPath: 'feature/login' });
    await listBranches();

    expect(branchSelect()).toHaveTextContent('feature/login');
    expect(folderHint()).toHaveTextContent('Collections in the repository root will be selected after cloning.');

    await clone();

    expect(cloneGitRepository).toHaveBeenCalledWith(expect.objectContaining({ branch: 'feature/login' }));
    expect(screen.getByTestId('clone-git-selected-count')).toHaveTextContent('2 of 2 selected');
  });

  it('drops the link\'s branch and folder when the URL is changed', async () => {
    collectionSearchResult.collections = collectionsAt('collections/api');
    renderFlow({ initialUrl: LINK_URL, initialRefPath: 'feature/login/collections/api' });
    await listBranches();

    typeUrl('https://github.com/acme/web');
    await advance(500);

    expect(branchSelect()).toHaveTextContent('main');
    expect(folderHint()).toBeNull();

    await clone();

    expect(cloneGitRepository).toHaveBeenCalledWith(expect.objectContaining({ branch: 'main' }));
    expect(screen.getByTestId('clone-git-selected-count')).toHaveTextContent('0 of 1 selected');
  });

  it('keeps the folder selection when another branch is picked', async () => {
    collectionSearchResult.collections = collectionsAt('collections/api', 'collections/web');
    renderFlow({ initialUrl: LINK_URL, initialRefPath: 'feature/login/collections/api' });
    await listBranches();

    fireEvent.click(branchSelect());
    fireEvent.click(screen.getByText('main'));
    expect(folderHint()).toHaveTextContent('Collections in collections/api will be selected after cloning.');

    await clone();

    expect(cloneGitRepository).toHaveBeenCalledWith(expect.objectContaining({ branch: 'main' }));
    expect(screen.getByTestId('clone-git-selected-count')).toHaveTextContent('1 of 2 selected');
  });

  it.each([
    ['a tag', () => Promise.resolve({ branches: ['main'], defaultBranch: 'main' }), 'main'],
    ['a ref when branches can\'t be listed', () => Promise.reject(new Error('listing failed')), '']
  ])('clones the default branch for %s and takes the folder after its first segment', async (_, listBranchesResult, defaultBranch) => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    branchListing = listBranchesResult();
    collectionSearchResult.collections = collectionsAt('collections/api', 'collections/web');
    renderFlow({ initialUrl: LINK_URL, initialRefPath: 'v1.2.0/collections/api' });
    await listBranches();

    expect(folderHint()).toHaveTextContent('Collections in collections/api will be selected after cloning.');

    await clone();

    expect(cloneGitRepository).toHaveBeenCalledWith(expect.objectContaining({ branch: defaultBranch }));
    expect(screen.getByTestId('clone-git-selected-count')).toHaveTextContent('1 of 2 selected');
  });

  it.each([
    ['a plain repository link', { initialUrl: LINK_URL }],
    ['a typed URL without an initial ref path', { url: LINK_URL }]
  ])('selects nothing after the scan for %s', async (_, props) => {
    collectionSearchResult.collections = collectionsAt('collections/api');
    renderFlow(props);
    await advance(500);

    expect(folderHint()).toBeNull();
    await clone();

    expect(cloneGitRepository).toHaveBeenCalledWith(expect.objectContaining({ branch: 'main' }));
    expect(screen.getByTestId('clone-git-selected-count')).toHaveTextContent('0 of 1 selected');
  });
});
