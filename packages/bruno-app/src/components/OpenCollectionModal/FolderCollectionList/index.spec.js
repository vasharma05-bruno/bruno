import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { Provider } from 'react-redux';
import { configureStore } from '@reduxjs/toolkit';
import { VirtuosoMockContext } from 'react-virtuoso';
import { ThemeProvider } from 'providers/Theme';
import { closeOpenCollectionModal, openCollectionsFromModal } from 'providers/ReduxStore/slices/open-collection-modal/actions';
import openCollectionModalReducer from 'providers/ReduxStore/slices/open-collection-modal';
import FolderCollectionList from './index';

jest.mock('providers/ReduxStore/slices/open-collection-modal/actions', () => ({
  closeOpenCollectionModal: jest.fn(() => ({ type: 'test/close-modal' })),
  openCollectionsFromModal: jest.fn((paths) => ({ type: 'test/open-collections', payload: paths }))
}));

const listResult = {
  id: 'search-1',
  type: 'list',
  collections: [{ path: '/work/team/zeta', name: 'Zeta' }, { path: '/work/team/api', name: 'API' }],
  folders: ['/work/team'],
  preselect: ['/work/team/api'],
  note: null
};

const renderList = (result) => {
  const initialState = openCollectionModalReducer(undefined, { type: 'init' });
  const store = configureStore({
    reducer: {
      openCollectionModal: openCollectionModalReducer,
      collections: (state = { collections: [] }) => state,
      workspaces: (state = { workspaces: [], activeWorkspaceUid: null }) => state
    },
    preloadedState: { openCollectionModal: { ...initialState, isOpen: true } }
  });
  render(
    <Provider store={store}>
      <ThemeProvider>
        <VirtuosoMockContext.Provider value={{ viewportHeight: 1000, itemHeight: 49 }}>
          <FolderCollectionList result={result} testIdPrefix="found" />
        </VirtuosoMockContext.Provider>
      </ThemeProvider>
    </Provider>
  );
};

describe('FolderCollectionList', () => {
  it('lists the collections found by path, with the preselected ones ticked', () => {
    renderList(listResult);

    expect(screen.getAllByTestId('found-row-name').map((name) => name.textContent)).toEqual(['API', 'Zeta']);
    expect(screen.getByTestId('found-search')).toHaveAttribute('placeholder', 'Search 2 collections');
    expect(screen.getByTestId('found-open-selected')).toHaveTextContent('Open 1 collection');
  });

  it('says no collections were found instead of showing an empty list', () => {
    renderList({ ...listResult, collections: [], preselect: [] });

    expect(screen.getByTestId('found-empty')).toHaveTextContent('No collections found in this folder');
    expect(screen.queryByTestId('found-search')).not.toBeInTheDocument();
  });

  it('opens the selected collections', () => {
    renderList(listResult);

    fireEvent.click(screen.getByTestId('found-open-selected'));

    expect(openCollectionsFromModal).toHaveBeenCalledWith(['/work/team/api']);
  });

  it('closes the modal on cancel', () => {
    renderList(listResult);

    fireEvent.click(screen.getByTestId('found-cancel'));

    expect(closeOpenCollectionModal).toHaveBeenCalledTimes(1);
  });
});
