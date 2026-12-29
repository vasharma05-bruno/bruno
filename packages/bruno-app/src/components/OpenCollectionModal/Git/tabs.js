import GitUrlTab from './GitUrlTab';

export const GIT_URL_TAB_ID = 'git-url';

export const GIT_PAGE_TABS = [
  { id: GIT_URL_TAB_ID, label: 'From Git repo URL', panelTestId: 'open-collection-git-panel', component: GitUrlTab }
];
