import { useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { closeOpenCollectionModal, openGitPage } from 'providers/ReduxStore/slices/open-collection-modal/actions';
import { selectPageParams } from 'providers/ReduxStore/slices/open-collection-modal/selectors';
import { OPEN_COLLECTION_PAGE } from 'utils/common/constants';
import GitTabs from './GitTabs';
import StyledWrapper from './StyledWrapper';
import { GIT_PAGE_TABS } from './tabs';

const Git = () => {
  const dispatch = useDispatch();
  const isBusy = useSelector((state) => state.openCollectionModal.pageBusy);
  const request = useSelector((state) => selectPageParams(state, OPEN_COLLECTION_PAGE.GIT));
  const [activeId, setActiveId] = useState(GIT_PAGE_TABS[0].id);
  const [shownRequestKey, setShownRequestKey] = useState(null);

  // A new request (a pasted link or another tab) shows its tab; the tab remounts below because its key changes.
  if (request && request.key !== shownRequestKey) {
    setShownRequestKey(request.key);
    setActiveId(request.params.tabId);
  }

  const closeModal = () => dispatch(closeOpenCollectionModal());

  const openTab = (tabId, params = {}) => {
    if (isBusy || !GIT_PAGE_TABS.some((tab) => tab.id === tabId)) {
      return;
    }
    dispatch(openGitPage({ tabId, ...params }));
  };

  const tabs = GIT_PAGE_TABS.map(({ id, label, panelTestId, component: TabContent }) => {
    const isRequested = request?.params.tabId === id;
    return {
      id,
      label,
      panelTestId,
      content: (
        <TabContent
          key={isRequested ? request.key : 'initial'}
          params={isRequested ? request.params : {}}
          openTab={openTab}
          closeModal={closeModal}
        />
      )
    };
  });

  if (tabs.length === 1) {
    return (
      <StyledWrapper className="flex flex-col flex-1 min-h-0">
        <div className="git-page-panel flex flex-col flex-1 min-h-0 overflow-y-auto" data-testid={tabs[0].panelTestId}>
          {tabs[0].content}
        </div>
      </StyledWrapper>
    );
  }

  return (
    <StyledWrapper className="flex flex-col flex-1 min-h-0">
      <GitTabs tabs={tabs} activeId={activeId} onSelect={setActiveId} locked={isBusy} />
    </StyledWrapper>
  );
};

export default Git;
