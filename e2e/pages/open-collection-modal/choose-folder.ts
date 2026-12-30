import * as path from 'path';
import { test, Page, ElectronApplication } from '../../playwright';
import { mockBrowseFiles } from '../request/body';
import { buildCollectionListLocators } from './collection-list';
import { dropPathsOnOpenCollectionModal, showOpenCollectionModal } from './shell';

export const buildChooseFolderLocators = (page: Page) => {
  const emptyState = () => page.getByTestId('choose-folder-empty');

  return {
    ...buildCollectionListLocators(page, 'choose-folder'),
    dropZone: () => page.getByTestId('choose-folder-drop-zone'),
    chooseLink: () => page.getByTestId('choose-folder-choose-link'),
    shortcut: () => page.getByTestId('choose-folder-drop-zone-shortcut'),
    emptyState,
    emptyStateTitle: () => emptyState().getByRole('heading')
  };
};

export const chooseFolders = async (page: Page, electronApp: ElectronApplication, folderPaths: string[]) => {
  await test.step(`Choose folders "${folderPaths.map((folderPath) => path.basename(folderPath)).join('", "')}"`, async () => {
    await mockBrowseFiles(electronApp, folderPaths);
    await showOpenCollectionModal(page, 'choose-folder');
    await buildChooseFolderLocators(page).chooseLink().click();
  });
};

export const dropFolders = async (page: Page, folderPaths: string[]) => {
  await dropPathsOnOpenCollectionModal(
    page,
    folderPaths,
    `Drop folders "${folderPaths.map((folderPath) => path.basename(folderPath)).join('", "')}" on the Open collection modal`
  );
};

export const selectListedCollections = async (page: Page, names: string[]) => {
  await test.step(`Select "${names.join('", "')}" in the Choose folder list`, async () => {
    const chooseFolder = buildChooseFolderLocators(page);
    for (const name of names) {
      await chooseFolder.row(name).click();
    }
  });
};

export const openListedCollection = async (page: Page, collectionName: string) => {
  await test.step(`Open "${collectionName}" from its row in the Choose folder list`, async () => {
    const chooseFolder = buildChooseFolderLocators(page);
    await chooseFolder.row(collectionName).hover();
    await chooseFolder.rowOpenButton(collectionName).click();
  });
};
