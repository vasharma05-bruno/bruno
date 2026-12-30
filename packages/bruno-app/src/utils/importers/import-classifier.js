import { isBrunoCollection } from './bruno-collection';
import { isInsomniaCollection } from './insomnia-collection';
import { isOpenCollection } from './opencollection';
import { isOpenApiSpec } from './openapi-collection';
import { isPostmanCollection } from './postman-collection';
import { isWSDLCollection } from './wsdl-collection';
import brunoPath from 'utils/common/path';

/**
 * @typedef {Object} ImportCandidate
 * @property {unknown} data - Parsed content
 * @property {string} [text] - Raw text the content was parsed from
 * @property {string} [filePath] - Path of the file on disk
 */

/**
 * @typedef {{ type: 'collection', format: 'openapi'|'wsdl'|'postman'|'insomnia'|'opencollection'|'bruno'|'bruno-zip', rawData: unknown, filePath?: string, rawContent?: string, sourceUrl?: string }} CollectionImportResult
 * @typedef {{ type: 'multiple', filesData: Array<Object>, skippedFileNames: string[] }} MultipleImportResult
 * @typedef {{ type: 'workspace-zip', file: { name: string, path: string } }} WorkspaceZipImportResult
 * @typedef {{ type: 'folder-root-file', filePath: string }} FolderRootFileImportResult
 * @typedef {{ type: 'git-repository', url: string, refPath: string }} GitRepositoryImportResult
 * @typedef {CollectionImportResult|MultipleImportResult|WorkspaceZipImportResult|FolderRootFileImportResult|GitRepositoryImportResult} ImportResult
 */

export const IMPORT_RESULT = Object.freeze({
  COLLECTION: 'collection',
  MULTIPLE: 'multiple',
  WORKSPACE_ZIP: 'workspace-zip',
  FOLDER_ROOT_FILE: 'folder-root-file',
  GIT_REPOSITORY: 'git-repository'
});

export const IMPORT_ERROR_CODE = Object.freeze({
  UNSUPPORTED_FORMAT: 'unsupported-format',
  WORKSPACE_FILE: 'workspace-file',
  WEB_PAGE: 'web-page'
});

const IMPORT_ERROR_MESSAGES = {
  [IMPORT_ERROR_CODE.UNSUPPORTED_FORMAT]: 'Unsupported collection format',
  [IMPORT_ERROR_CODE.WORKSPACE_FILE]: 'This is a Bruno workspace file, not a collection. Choose its folder to open the workspace.',
  [IMPORT_ERROR_CODE.WEB_PAGE]: 'This URL returned a web page, not a collection export. Use the link to the raw file instead.'
};

export const createImportError = (code) => Object.assign(new Error(IMPORT_ERROR_MESSAGES[code]), { code });

const HTML_DOCUMENT = /^\uFEFF?\s*(?:<!doctype\s+html\b|<html\b)/i;

const isWorkspaceFile = (data) => data?.info?.type === 'workspace';

const isOpenCollectionExport = (data) => isOpenCollection(data) && data.bundled !== false && !isWorkspaceFile(data);

const IMPORT_FORMATS = [
  ['openapi', isOpenApiSpec],
  ['wsdl', isWSDLCollection],
  ['postman', isPostmanCollection],
  ['insomnia', isInsomniaCollection],
  ['opencollection', isOpenCollectionExport],
  ['bruno', isBrunoCollection]
];

const detectImportFormat = (data) => IMPORT_FORMATS.find(([, matches]) => matches(data))?.[0];

// Format checks read properties of the data, so content that failed to parse must not reach them.
const hasContent = (data) => data !== undefined && data !== null;

// The file that makes its folder a workspace or a collection: opening that folder is what the user wants.
const FOLDER_ROOT_FILES = new Map([
  ['workspace.yml', (data) => isWorkspaceFile(data)],
  ['opencollection.yml', (data) => isOpenCollection(data) && data.bundled === false && !isWorkspaceFile(data)],
  ['bruno.json', (data) => data.type === 'collection' && typeof data.name === 'string']
]);

const isFolderRootFile = ({ data, filePath }) => {
  if (!filePath || !hasContent(data)) {
    return false;
  }
  const matchesRootFile = FOLDER_ROOT_FILES.get(brunoPath.basename(filePath));
  return Boolean(matchesRootFile && matchesRootFile(data));
};

const IMPORT_DETECTORS = [
  {
    type: IMPORT_RESULT.COLLECTION,
    matches: ({ data }) => hasContent(data) && Boolean(detectImportFormat(data)),
    toResult: ({ data }) => ({ type: IMPORT_RESULT.COLLECTION, format: detectImportFormat(data), rawData: data })
  },
  {
    type: IMPORT_RESULT.FOLDER_ROOT_FILE,
    matches: isFolderRootFile,
    toResult: ({ filePath }) => ({ type: IMPORT_RESULT.FOLDER_ROOT_FILE, filePath })
  }
];

/**
 * @param {ImportCandidate} candidate
 * @returns {ImportResult|null} The result of the first detector that matches
 */
export const findImportResult = (candidate) => {
  const detector = IMPORT_DETECTORS.find(({ matches }) => matches(candidate));
  return detector ? detector.toResult(candidate) : null;
};

const getImportErrorCode = ({ data, text }) => {
  if (typeof text === 'string' && HTML_DOCUMENT.test(text)) {
    return IMPORT_ERROR_CODE.WEB_PAGE;
  }
  return isWorkspaceFile(data) ? IMPORT_ERROR_CODE.WORKSPACE_FILE : IMPORT_ERROR_CODE.UNSUPPORTED_FORMAT;
};

/**
 * @param {ImportCandidate} candidate
 * @returns {ImportResult}
 * @throws {Error} With a `code` from IMPORT_ERROR_CODE when no detector matches
 */
export const classifyImportData = (candidate) => {
  const result = findImportResult(candidate);
  if (!result) {
    throw createImportError(getImportErrorCode(candidate));
  }
  return result;
};
