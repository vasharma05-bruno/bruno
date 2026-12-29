import * as fs from 'fs';
import * as path from 'path';
import { test, expect } from '../../../playwright';
import { buildCommonLocators, closeAllCollections, dismissModalIfOpen } from '../../../pages';
import {
  buildOpenCollectionModalLocators,
  closeOpenCollectionModal,
  showOpenCollectionModal
} from '../../../pages/open-collection-modal/shell';
import {
  buildImportPageLocators,
  dropImportFilesFromDisk,
  openImportListedCollection,
  selectImportFiles
} from '../../../pages/open-collection-modal/import-page';

const ROUTING_FIXTURES = path.join(__dirname, 'fixtures', 'routing');

const copyRoutingFixture = async (createTmpDir: (tag?: string) => Promise<string>, name: string) => {
  const folderPath = path.join(await createTmpDir(`import-routing-${name}`), name);
  await fs.promises.cp(path.join(ROUTING_FIXTURES, name), folderPath, { recursive: true });
  return folderPath;
};

test.describe('Open collection modal: Import routes workspace and collection files to their folder', () => {
  test.afterEach(async ({ pageWithUserData: page }) => {
    await dismissModalIfOpen(page);
    await closeOpenCollectionModal(page);
    await closeAllCollections(page);
    await test.step('Wait for the toasts to disappear', async () => {
      await expect(buildCommonLocators(page).toast.all()).toHaveCount(0);
    });
  });

  test('a picked workspace.yml lists its collections on Import, and Back returns to the Import page', async ({ pageWithUserData: page, createTmpDir }) => {
    const openCollectionModal = buildOpenCollectionModalLocators(page);
    const importPage = buildImportPageLocators(page);
    const workspacePath = await copyRoutingFixture(createTmpDir, 'team-workspace');

    await selectImportFiles(page, [path.join(workspacePath, 'workspace.yml')]);

    await test.step('Verify the header names the picked file and Import stays marked in the menu', async () => {
      await expect(openCollectionModal.pageTitle()).toHaveText('Selected file');
      await expect(openCollectionModal.root().getByText(/workspace\.yml$/)).toBeVisible();
      await expect(openCollectionModal.backButton()).toBeVisible();
      await expect(openCollectionModal.menuItem('import')).toHaveAttribute('aria-current', 'page');
    });

    await test.step('Verify the note offers the workspace above its collections', async () => {
      await expect(openCollectionModal.note()).toContainText('These collections are part of the team-workspace.');
      await expect(openCollectionModal.noteActionButton()).toHaveText('Open as workspace');
      await expect(importPage.rowNames()).toHaveText(['Routing API', 'Routing Docs']);
      await expect(importPage.textInput()).toHaveCount(0);
    });

    await test.step('Go back', async () => {
      await openCollectionModal.backButton().click();
    });

    await test.step('Verify the Import page is back without the list', async () => {
      await expect(openCollectionModal.pageTitle()).toHaveText('Import');
      await expect(importPage.textInput()).toBeVisible();
      await expect(importPage.dropZone()).toBeVisible();
      await expect(importPage.list()).toHaveCount(0);
      await expect(openCollectionModal.note()).toHaveCount(0);
    });
  });

  test('opens a collection listed for a picked workspace.yml', async ({ pageWithUserData: page, createTmpDir }) => {
    const { sidebar, toast } = buildCommonLocators(page);
    const openCollectionModal = buildOpenCollectionModalLocators(page);
    const workspacePath = await copyRoutingFixture(createTmpDir, 'team-workspace');

    await selectImportFiles(page, [path.join(workspacePath, 'workspace.yml')]);
    await openImportListedCollection(page, 'Routing API');

    await test.step('Verify the collection opens and the modal closes', async () => {
      await expect(toast.byMessage('Collection added to workspace')).toBeVisible();
      await expect(openCollectionModal.root()).toBeHidden();
      await expect(sidebar.collection('Routing API')).toBeVisible();
      await expect(sidebar.collection('Routing Docs')).toHaveCount(0);
    });
  });

  test('a picked bruno.json opens its collection', async ({ pageWithUserData: page, createTmpDir }) => {
    const { import: importLocators, sidebar, toast } = buildCommonLocators(page);
    const openCollectionModal = buildOpenCollectionModalLocators(page);
    const collectionPath = await copyRoutingFixture(createTmpDir, 'bruno-json-collection');

    await selectImportFiles(page, [path.join(collectionPath, 'bruno.json')]);

    await test.step('Verify the collection opens without the import location dialog', async () => {
      await expect(toast.byMessage('Collection added to workspace')).toBeVisible();
      await expect(openCollectionModal.root()).toBeHidden();
      await expect(importLocators.locationModal()).toBeHidden();
      await expect(sidebar.collection('Routing Bruno JSON')).toBeVisible();
    });
  });

  test('a dropped opencollection.yml opens its collection, and picking it again switches to it', async ({ pageWithUserData: page, createTmpDir }) => {
    const { sidebar, toast } = buildCommonLocators(page);
    const openCollectionModal = buildOpenCollectionModalLocators(page);
    const collectionPath = await copyRoutingFixture(createTmpDir, 'own-opencollection');
    const rootFilePath = path.join(collectionPath, 'opencollection.yml');

    await showOpenCollectionModal(page, 'import');
    await dropImportFilesFromDisk(page, [rootFilePath]);

    await test.step('Verify the collection opens', async () => {
      await expect(toast.byMessage('Collection added to workspace')).toBeVisible();
      await expect(openCollectionModal.root()).toBeHidden();
      await expect(sidebar.collection('Routing Own OpenCollection')).toHaveCount(1);
    });

    await selectImportFiles(page, [rootFilePath]);

    await test.step('Verify Bruno switches to the open collection instead of opening it twice', async () => {
      await expect(toast.byMessage('Routing Own OpenCollection is already open')).toBeVisible();
      await expect(openCollectionModal.root()).toBeHidden();
      await expect(sidebar.collection('Routing Own OpenCollection')).toHaveCount(1);
    });
  });
});
