import { classifyImportData, createImportError, findImportResult, IMPORT_ERROR_CODE, IMPORT_RESULT } from './import-classifier';

const openApi = { openapi: '3.0.0', info: { title: 'Orders', version: '1' }, paths: {} };
const postman = { info: { name: 'Orders', schema: 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json' }, item: [] };
const insomnia = { _type: 'export', __export_format: 4, resources: [] };
const openCollection = { opencollection: '1.0.0', info: { name: 'Orders' } };
const brunoExport = { version: '1', name: 'Orders', items: [] };
const wsdl = '<wsdl:definitions xmlns:wsdl="http://schemas.xmlsoap.org/wsdl/"><wsdl:types/></wsdl:definitions>';
const workspace = { opencollection: '1.0.0', info: { name: 'Petstore', type: 'workspace' }, collections: [] };
const ownOpenCollection = { ...openCollection, bundled: false };
const brunoConfig = { version: '1', name: 'Orders', type: 'collection' };
const WORKSPACE_FILE = 'This is a Bruno workspace file, not a collection. Choose its folder to open the workspace.';
const WEB_PAGE = 'This URL returned a web page, not a collection export. Use the link to the raw file instead.';

describe('import classifier', () => {
  describe('findImportResult', () => {
    it.each([
      ['openapi', openApi],
      ['wsdl', wsdl],
      ['postman', postman],
      ['insomnia', insomnia],
      ['opencollection', openCollection],
      ['bruno', brunoExport]
    ])('recognises a %s collection export', (format, data) => {
      expect(findImportResult({ data })).toEqual({ type: IMPORT_RESULT.COLLECTION, format, rawData: data });
    });

    it('uses the first format that matches', () => {
      const openApiAlsoOpenCollection = { ...openApi, opencollection: '1.0.0' };

      expect(findImportResult({ data: openApiAlsoOpenCollection })).toMatchObject({ type: IMPORT_RESULT.COLLECTION, format: 'openapi' });
    });

    it.each([
      ['data in no known format', { hello: 'world' }],
      ['a workspace file', workspace],
      ['a collection\'s own opencollection.yml', { ...openCollection, bundled: false }],
      ['nothing', undefined]
    ])('finds nothing for %s', (_description, data) => {
      expect(findImportResult({ data, text: 'raw', filePath: '/work/file.yml' })).toBeNull();
    });
  });

  describe('folder root files', () => {
    it.each([
      ['workspace.yml', workspace],
      ['opencollection.yml', ownOpenCollection],
      ['bruno.json', brunoConfig]
    ])('sends a picked %s to its folder', (fileName, data) => {
      const filePath = `/work/orders/${fileName}`;

      expect(findImportResult({ data, filePath })).toEqual({ type: IMPORT_RESULT.FOLDER_ROOT_FILE, filePath });
    });

    it.each([
      ['a workspace file named workspace.json', '/work/petstore/workspace.json', workspace],
      ['a workspace file named opencollection.yml', '/work/petstore/opencollection.yml', workspace],
      ['a collection\'s opencollection.yml under another name', '/work/orders/orders.yml', ownOpenCollection],
      ['a collection\'s bruno.json under another name', '/work/orders/config.json', brunoConfig],
      ['a bruno.json that is not a collection', '/work/orders/bruno.json', { version: '1', name: 'Orders' }],
      ['a bruno.json without a name', '/work/orders/bruno.json', { version: '1', type: 'collection' }],
      ['a workspace.yml that is not a workspace', '/work/petstore/workspace.yml', ownOpenCollection],
      ['a file named like an object property', '/work/orders/constructor', brunoConfig],
      ['an empty bruno.json', '/work/orders/bruno.json', null]
    ])('does not send %s to its folder', (_description, filePath, data) => {
      expect(findImportResult({ data, filePath })).toBeNull();
    });

    it.each([
      ['a workspace', workspace],
      ['a collection\'s own opencollection.yml', ownOpenCollection],
      ['a collection\'s bruno.json', brunoConfig]
    ])('needs a file on disk to send %s to its folder', (_description, data) => {
      expect(findImportResult({ data, text: JSON.stringify(data) })).toBeNull();
    });

    it('imports a bundled OpenCollection export named opencollection.yml instead of opening its folder', () => {
      const bundled = { ...openCollection, bundled: true };

      expect(findImportResult({ data: bundled, filePath: '/work/orders/opencollection.yml' })).toEqual({
        type: IMPORT_RESULT.COLLECTION,
        format: 'opencollection',
        rawData: bundled
      });
    });

    it('imports a Bruno export named bruno.json instead of opening its folder', () => {
      const exported = { ...brunoExport, type: 'collection' };

      expect(findImportResult({ data: exported, filePath: '/work/orders/bruno.json' })).toMatchObject({
        type: IMPORT_RESULT.COLLECTION,
        format: 'bruno'
      });
    });
  });

  describe('classifyImportData', () => {
    it('returns the result it finds', () => {
      expect(classifyImportData({ data: postman, text: JSON.stringify(postman) })).toEqual({
        type: IMPORT_RESULT.COLLECTION,
        format: 'postman',
        rawData: postman
      });
    });

    it('prefers a recognised collection over the text it came from', () => {
      expect(classifyImportData({ data: openApi, text: '<html></html>' })).toMatchObject({ format: 'openapi' });
    });

    it.each([
      ['a DOCTYPE', '<!DOCTYPE html><html></html>'],
      ['an html root', '<html lang="en"><body></body></html>'],
      ['a lower case doctype after a byte order mark and blank lines', '\uFEFF\n\n  <!doctype html>'],
      ['a DOCTYPE whose content YAML could not parse', '<!DOCTYPE html>\n<p>key: [unclosed</p>']
    ])('says the text is a web page when it starts with %s', (_description, text) => {
      expect(() => classifyImportData({ data: undefined, text })).toThrow(expect.objectContaining({
        code: IMPORT_ERROR_CODE.WEB_PAGE,
        message: WEB_PAGE
      }));
    });

    it.each([
      ['XML that is not HTML', '<?xml version="1.0"?><catalog/>'],
      ['an element whose name only starts with html', '<htmlish/>'],
      ['HTML that is not at the start', 'notes\n<html></html>']
    ])('does not call %s a web page', (_description, text) => {
      expect(() => classifyImportData({ data: undefined, text })).toThrow(expect.objectContaining({
        code: IMPORT_ERROR_CODE.UNSUPPORTED_FORMAT
      }));
    });

    it('says a workspace file is not a collection', () => {
      expect(() => classifyImportData({ data: workspace })).toThrow(expect.objectContaining({
        code: IMPORT_ERROR_CODE.WORKSPACE_FILE,
        message: WORKSPACE_FILE
      }));
    });

    it('says when data is in no format it knows', () => {
      expect(() => classifyImportData({ data: { hello: 'world' } })).toThrow(expect.objectContaining({
        code: IMPORT_ERROR_CODE.UNSUPPORTED_FORMAT,
        message: 'Unsupported collection format'
      }));
    });
  });

  describe('createImportError', () => {
    it.each([
      [IMPORT_ERROR_CODE.UNSUPPORTED_FORMAT, 'Unsupported collection format'],
      [IMPORT_ERROR_CODE.WORKSPACE_FILE, WORKSPACE_FILE],
      [IMPORT_ERROR_CODE.WEB_PAGE, WEB_PAGE]
    ])('gives the %s error its message and code', (code, message) => {
      const error = createImportError(code);

      expect(error).toBeInstanceOf(Error);
      expect(error).toMatchObject({ code, message });
    });
  });
});
