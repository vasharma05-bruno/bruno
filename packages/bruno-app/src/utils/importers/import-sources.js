import jsyaml from 'js-yaml';
import { callIpc } from 'utils/common/ipc';
import { GIT_HOST_LINK, parseGitHostLink } from 'utils/git';
import { isValidUrl } from 'utils/url/index';
import { getFetchErrorMessage } from './common';
import { parseFileText } from './file-reader';
import { classifyImportData, createImportError, findImportResult, IMPORT_ERROR_CODE, IMPORT_RESULT } from './import-classifier';
import { isSwagger2Spec } from './openapi-collection';

const ZIP_FILE = /\.zip$/i;
const XML_TEXT = /^\s*</;
const XML_PROLOG_ITEM = /<\?[\s\S]*?\?>|<!--[\s\S]*?-->|<!DOCTYPE[^>]*>/gi;
const WSDL_ROOT = /^\s*<(?:wsdl:)?definitions[\s/>]/;
export const HTTP_URL = /^https?:\/\//i;

const isWsdlText = (text) => WSDL_ROOT.test(text.replace(XML_PROLOG_ITEM, ''));

const readImportableText = (filePath) => callIpc('renderer:collection-search:read-importable-file', { path: filePath });

const describeFileOnDisk = (name) => ({ name, type: /\.json$/i.test(name) ? 'application/json' : '' });

const readZip = async (zipFilePath, fileName) => {
  if (await callIpc('renderer:is-bruno-workspace-zip', zipFilePath)) {
    return { type: IMPORT_RESULT.WORKSPACE_ZIP, file: { name: fileName, path: zipFilePath } };
  }
  if (!(await callIpc('renderer:is-bruno-collection-zip', zipFilePath))) {
    throw new Error('The ZIP file is not a valid Bruno collection');
  }
  return { type: IMPORT_RESULT.COLLECTION, format: 'bruno-zip', rawData: { zipFilePath, collectionName: fileName.replace(ZIP_FILE, '') } };
};

const withFileDetails = (result, text, filePath) => {
  if (result.format === 'openapi') {
    return { ...result, filePath, rawContent: text };
  }
  return result.format === 'wsdl' ? { ...result, filePath } : result;
};

const parseImportFile = (text, file, filePath) => {
  const data = parseFileText(text, file);
  if (!data) {
    throw new Error('Failed to parse file content');
  }
  return withFileDetails(classifyImportData({ data, filePath }), text, filePath);
};

const parseFileForBulkImport = (text, file, filePath) => {
  const data = parseFileText(text, file);
  const result = findImportResult({ data, filePath });
  if (result?.type !== IMPORT_RESULT.COLLECTION) {
    return null;
  }
  const { format } = result;
  return { file, data, type: format, filePath, rawContent: format === 'openapi' && !isSwagger2Spec(data) ? text : undefined };
};

const readSeveralFiles = async (files, readFileForBulkImport) => {
  const results = await Promise.all(files.map(async (file) => {
    try {
      return await readFileForBulkImport(file);
    } catch (error) {
      console.warn(`Failed to process file ${file.name}:`, error);
      return null;
    }
  }));
  const filesData = results.filter(Boolean);
  if (filesData.length === 0) {
    throw new Error('No valid collections found in the selected files');
  }
  const skippedFileNames = files.filter((file, index) => !results[index]).map((file) => file.name);
  return { type: IMPORT_RESULT.MULTIPLE, filesData, skippedFileNames };
};

export const readImportFiles = async (files) => {
  const zipFiles = files.filter((file) => ZIP_FILE.test(file.name));
  if (zipFiles.length > 0 && zipFiles.length < files.length) {
    throw new Error('Cannot mix ZIP files with other file types. Please select either a single ZIP file OR collection files (JSON/YAML)');
  }
  if (zipFiles.length > 1) {
    throw new Error('Multiple ZIP files selected. Please select only one ZIP file at a time for import.');
  }
  if (zipFiles.length === 1) {
    return readZip(window.ipcRenderer.getFilePath(zipFiles[0]), zipFiles[0].name);
  }
  if (files.length > 1) {
    return readSeveralFiles(files, async (file) => parseFileForBulkImport(await file.text(), file, window.ipcRenderer.getFilePath(file)));
  }
  const [file] = files;
  return parseImportFile(await file.text(), file, window.ipcRenderer.getFilePath(file));
};

const readImportableFile = async ({ path, name }) => {
  if (ZIP_FILE.test(name)) {
    return readZip(path, name);
  }
  return parseImportFile(await readImportableText(path), describeFileOnDisk(name), path);
};

export const readImportableFiles = (files) => {
  if (files.length === 1) {
    return readImportableFile(files[0]);
  }
  return readSeveralFiles(files, async ({ path, name }) => parseFileForBulkImport(await readImportableText(path), describeFileOnDisk(name), path));
};

const parseFetchedBody = (body) => {
  try {
    const data = jsyaml.load(body, { schema: jsyaml.JSON_SCHEMA });
    return data !== null && typeof data === 'object' ? data : undefined;
  } catch {
    return undefined;
  }
};

const readImportUrl = async (url) => {
  if (/[\r\n]/.test(url) || !isValidUrl(url)) {
    throw new Error('Please enter a valid URL');
  }
  let body;
  try {
    body = await callIpc('renderer:fetch-api-spec', url);
  } catch (error) {
    throw new Error(getFetchErrorMessage(error, url));
  }
  const result = classifyImportData({ data: parseFetchedBody(body), text: body });
  return { ...result, sourceUrl: url, rawContent: body };
};

const parseRawText = (text) => {
  let data = null;
  try {
    data = JSON.parse(text);
  } catch (jsonError) {
    try {
      data = jsyaml.load(text, { schema: jsyaml.JSON_SCHEMA });
    } catch (yamlError) {
      data = null;
    }
  }
  if (!data || typeof data !== 'object') {
    throw new Error('Could not parse the text as JSON or YAML');
  }
  return data;
};

const readRawText = async (text) => {
  if (XML_TEXT.test(text)) {
    if (!isWsdlText(text)) {
      throw createImportError(IMPORT_ERROR_CODE.UNSUPPORTED_FORMAT);
    }
    return { type: IMPORT_RESULT.COLLECTION, format: 'wsdl', rawData: text.trim() };
  }
  return classifyImportData({ data: parseRawText(text) });
};

// A Git link has no content to classify yet: a repository goes to the Git page, a file in it is fetched through its raw URL.
export const readImportText = async (value) => {
  const text = value.trim();
  const gitLink = parseGitHostLink(text);
  if (gitLink?.type === GIT_HOST_LINK.REPOSITORY) {
    return { type: IMPORT_RESULT.GIT_REPOSITORY, url: gitLink.url, refPath: gitLink.refPath };
  }
  if (gitLink?.type === GIT_HOST_LINK.FILE) {
    return readImportUrl(gitLink.url);
  }
  return HTTP_URL.test(text) ? readImportUrl(text) : readRawText(value);
};
