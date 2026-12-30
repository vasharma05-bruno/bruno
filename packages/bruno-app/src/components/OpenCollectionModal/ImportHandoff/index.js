import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import toast from 'react-hot-toast';
import BulkImportCollectionLocation from 'components/Sidebar/BulkImportCollectionLocation';
import ImportCollectionLocation from 'components/Sidebar/ImportCollectionLocation';
import PostmanPackageReport from 'components/Sidebar/PostmanPackageReport';
import ImportWorkspace from 'components/WorkspaceSidebar/ImportWorkspace';
import usePostmanPackagePrompt from 'hooks/usePostmanPackagePrompt';
import { importCollection, importCollectionFromZip } from 'providers/ReduxStore/slices/collections/actions';
import { importRequestTaken } from 'providers/ReduxStore/slices/open-collection-modal';
import {
  closeOpenCollectionModal,
  findCollectionsForImportedFile,
  loadImportableFiles,
  openGitPage
} from 'providers/ReduxStore/slices/open-collection-modal/actions';
import { formatIpcError } from 'utils/common/error';
import { isDirectory } from 'utils/filesystem';
import { IMPORT_RESULT } from 'utils/importers/import-classifier';
import { GIT_URL_TAB_ID } from '../Git/tabs';

export const ImportHandoffContext = createContext(null);

export const useImportHandoff = () => useContext(ImportHandoffContext);

const reportFailedImport = async (collectionLocation) => {
  const isFolder = await isDirectory(collectionLocation);
  toast.error(isFolder ? 'Failed to import the collection' : `Failed to import the collection: ${collectionLocation} is not an existing folder`);
};

const IMPORT_HANDOFFS = {
  [IMPORT_RESULT.COLLECTION]: {
    renderDialog: (importData, { onClose, handleSubmit }) => (
      <ImportCollectionLocation
        rawData={importData.rawData}
        format={importData.format}
        sourceUrl={importData.sourceUrl}
        filePath={importData.filePath}
        rawContent={importData.rawContent}
        onClose={onClose}
        handleSubmit={handleSubmit}
      />
    )
  },
  [IMPORT_RESULT.MULTIPLE]: {
    renderDialog: (importData, { onClose, handleSubmit }) => (
      <BulkImportCollectionLocation importData={importData} onClose={onClose} handleSubmit={handleSubmit} />
    )
  },
  [IMPORT_RESULT.WORKSPACE_ZIP]: {
    renderDialog: (importData, { onClose }) => <ImportWorkspace initialFile={importData.file} onClose={onClose} />
  },
  [IMPORT_RESULT.FOLDER_ROOT_FILE]: {
    route: (result) => findCollectionsForImportedFile(result.filePath)
  },
  [IMPORT_RESULT.GIT_REPOSITORY]: {
    route: (result) => openGitPage({ tabId: GIT_URL_TAB_ID, url: result.url, refPath: result.refPath })
  }
};

const ImportHandoff = ({ children }) => {
  const dispatch = useDispatch();
  const [importData, setImportData] = useState(null);
  const importRequest = useSelector((state) => state.openCollectionModal.importRequest);
  const isImportingRef = useRef(false);
  const { postmanPackagePrompt, clearPostmanPackagePrompt, handleImportResolved } = usePostmanPackagePrompt();

  const importFrom = useCallback(async (loadImportData) => {
    const loaded = await dispatch(loadImportData);
    if (!loaded) {
      return;
    }
    const handoff = IMPORT_HANDOFFS[loaded.type];
    if (handoff.route) {
      await dispatch(handoff.route(loaded));
      return;
    }
    setImportData(loaded);
    dispatch(closeOpenCollectionModal());
  }, [dispatch]);

  useEffect(() => {
    if (importRequest) {
      dispatch(importRequestTaken());
      importFrom(loadImportableFiles(importRequest.files));
    }
  }, [importRequest, importFrom, dispatch]);

  useEffect(() => {
    if (importData) {
      document.getElementById('collection-location')?.focus();
    }
  }, [importData]);

  const closeImport = () => setImportData(null);

  const importToLocation = (convertedCollection, collectionLocation, options = {}) => {
    if (isImportingRef.current) {
      return;
    }
    isImportingRef.current = true;

    const importAction = options.isZipImport
      ? importCollectionFromZip(convertedCollection.zipFilePath, collectionLocation)
      : importCollection(convertedCollection, collectionLocation, options);

    dispatch(importAction)
      .then((importedItem) => {
        if (!importedItem) {
          return reportFailedImport(collectionLocation);
        }
        closeImport();
        handleImportResolved(convertedCollection, importedItem);
      })
      .catch((error) => toast.error(formatIpcError(error) || 'Failed to import the collection'))
      .finally(() => {
        isImportingRef.current = false;
      });
  };

  const renderImportDialog = () => {
    if (!importData) {
      return null;
    }
    return IMPORT_HANDOFFS[importData.type].renderDialog(importData, { onClose: closeImport, handleSubmit: importToLocation });
  };

  return (
    <ImportHandoffContext.Provider value={importFrom}>
      {children}
      {renderImportDialog()}
      {postmanPackagePrompt ? (
        <PostmanPackageReport
          key={postmanPackagePrompt.collectionPath}
          report={postmanPackagePrompt.report}
          collectionPath={postmanPackagePrompt.collectionPath}
          onClose={clearPostmanPackagePrompt}
        />
      ) : null}
    </ImportHandoffContext.Provider>
  );
};

export default ImportHandoff;
