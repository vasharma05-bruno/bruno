import { callIpc } from 'utils/common/ipc';
import { readImportableFiles, readImportFiles, readImportText } from './import-sources';

jest.mock('utils/common/ipc', () => ({ callIpc: jest.fn() }));

const openApi = { openapi: '3.0.0', info: { title: 'Orders', version: '1' }, paths: {} };
const swagger = { swagger: '2.0', info: { title: 'Orders', version: '1' }, paths: {} };
const postman = { info: { name: 'Orders', schema: 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json' }, item: [] };
const insomnia = { _type: 'export', __export_format: 4, resources: [] };
const openCollection = { opencollection: '1.0.0', info: { name: 'Orders' } };
const brunoExport = { version: '1', name: 'Orders', items: [] };
const wsdl = '<wsdl:definitions xmlns:wsdl="http://schemas.xmlsoap.org/wsdl/"><wsdl:types/></wsdl:definitions>';
const openApiYaml = 'openapi: 3.0.0\ninfo:\n  title: Orders\n  version: "1"\npaths: {}\n';
const workspace = { opencollection: '1.0.0', info: { name: 'Petstore', type: 'workspace' }, collections: [], specs: [], docs: '' };
const WORKSPACE_FILE = 'This is a Bruno workspace file, not a collection. Choose its folder to open the workspace.';
const WEB_PAGE = 'This URL returned a web page, not a collection export. Use the link to the raw file instead.';
const zipKinds = (kinds) => callIpc.mockImplementation((channel) => Promise.resolve(
  (channel === 'renderer:is-bruno-workspace-zip' && kinds.includes('workspace'))
  || (channel === 'renderer:is-bruno-collection-zip' && kinds.includes('collection'))
));

const file = (name, content = '') => ({
  name,
  type: '',
  text: () => Promise.resolve(typeof content === 'string' ? content : JSON.stringify(content))
});

describe('import sources', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    window.ipcRenderer = { getFilePath: (picked) => `/files/${picked.name}` };
  });

  afterEach(() => {
    delete window.ipcRenderer;
  });

  describe('readImportFiles', () => {
    it('keeps the path and text of an OpenAPI file', async () => {
      const text = JSON.stringify(openApi);

      await expect(readImportFiles([file('openapi.json', text)])).resolves.toEqual({
        type: 'collection',
        format: 'openapi',
        rawData: openApi,
        filePath: '/files/openapi.json',
        rawContent: text
      });
    });

    it('keeps the path of a WSDL file', async () => {
      await expect(readImportFiles([file('orders.wsdl', wsdl)])).resolves.toEqual({
        type: 'collection',
        format: 'wsdl',
        rawData: wsdl,
        filePath: '/files/orders.wsdl'
      });
    });

    it.each([
      ['postman', postman],
      ['insomnia', insomnia],
      ['opencollection', openCollection]
    ])('recognises a %s file', async (format, data) => {
      await expect(readImportFiles([file('export.json', data)])).resolves.toEqual({ type: 'collection', format, rawData: data });
    });

    it('says when a file is in no format it knows', async () => {
      await expect(readImportFiles([file('notes.json', { hello: 'world' })])).rejects.toMatchObject({
        code: 'unsupported-format',
        message: 'Unsupported collection format'
      });
    });

    it.each([
      ['a .wsdl file', 'orders.wsdl', ''],
      ['an .xml file', 'orders.xml', 'text/xml']
    ])('says %s holding a web page is in no format it knows, not that it is a web page', async (label, name, type) => {
      const page = { ...file(name, '<!DOCTYPE html><html><body>Orders</body></html>'), type };

      await expect(readImportFiles([page])).rejects.toMatchObject({
        code: 'unsupported-format',
        message: 'Unsupported collection format'
      });
    });

    it('recognises an OpenCollection export marked as bundled', async () => {
      const exported = { ...openCollection, bundled: true };

      await expect(readImportFiles([file('orders.yml', exported)])).resolves.toEqual({ type: 'collection', format: 'opencollection', rawData: exported });
    });

    it.each([
      ['a collection\'s own opencollection.yml', 'opencollection.yml', { ...openCollection, bundled: false }],
      ['a collection\'s bruno.json', 'bruno.json', { version: '1', name: 'Orders', type: 'collection' }],
      ['a workspace.yml', 'workspace.yml', workspace]
    ])('sends %s to the folder it belongs to', async (_description, name, data) => {
      await expect(readImportFiles([file(name, data)])).resolves.toEqual({ type: 'folder-root-file', filePath: `/files/${name}` });
    });

    it('skips a collection\'s own opencollection.yml when several files are picked', async () => {
      const result = await readImportFiles([file('orders.json', postman), file('opencollection.yml', { ...openCollection, bundled: false })]);

      expect(result).toMatchObject({ type: 'multiple', skippedFileNames: ['opencollection.yml'] });
    });

    it('skips a workspace.yml and a bruno.json when several files are picked', async () => {
      const result = await readImportFiles([
        file('orders.json', postman),
        file('workspace.yml', workspace),
        file('bruno.json', { version: '1', name: 'Orders', type: 'collection' })
      ]);

      expect(result).toMatchObject({ type: 'multiple', skippedFileNames: ['workspace.yml', 'bruno.json'] });
    });

    it('says when a file holds nothing usable', async () => {
      await expect(readImportFiles([file('empty.json', 'null')])).rejects.toThrow('Failed to parse file content');
    });

    it('passes on a parse failure', async () => {
      await expect(readImportFiles([file('broken.json', '{ nope')])).rejects.toThrow('ensure it is valid JSON or YAML');
    });

    it('accepts a Bruno ZIP, whatever the case of its extension', async () => {
      zipKinds(['collection']);

      await expect(readImportFiles([file('Orders.ZIP')])).resolves.toEqual({
        type: 'collection',
        format: 'bruno-zip',
        rawData: { zipFilePath: '/files/Orders.ZIP', collectionName: 'Orders' }
      });
      expect(callIpc).toHaveBeenCalledWith('renderer:is-bruno-collection-zip', '/files/Orders.ZIP');
    });

    it('refuses a ZIP that is not a Bruno collection', async () => {
      callIpc.mockResolvedValue(false);

      await expect(readImportFiles([file('other.zip')])).rejects.toThrow('The ZIP file is not a valid Bruno collection');
    });

    it('hands a workspace export ZIP over to the workspace import, before checking for a collection', async () => {
      zipKinds(['workspace', 'collection']);

      await expect(readImportFiles([file('Petstore.zip')])).resolves.toEqual({
        type: 'workspace-zip',
        file: { name: 'Petstore.zip', path: '/files/Petstore.zip' }
      });
      expect(callIpc).toHaveBeenCalledWith('renderer:is-bruno-workspace-zip', '/files/Petstore.zip');
      expect(callIpc).not.toHaveBeenCalledWith('renderer:is-bruno-collection-zip', expect.anything());
    });

    it.each([
      ['YAML workspace file not named workspace.yml', 'petstore.yml', 'opencollection: 1.0.0\ninfo:\n  name: Petstore\n  type: workspace\n'],
      ['workspace.json', 'workspace.json', JSON.stringify(workspace)]
    ])('says a %s is not a collection', async (_format, name, text) => {
      await expect(readImportFiles([file(name, text)])).rejects.toMatchObject({ code: 'workspace-file', message: WORKSPACE_FILE });
    });

    it('skips a workspace file when several files are picked', async () => {
      const result = await readImportFiles([file('orders.json', postman), file('workspace.json', workspace)]);

      expect(result).toMatchObject({ type: 'multiple', skippedFileNames: ['workspace.json'] });
    });

    it('refuses a ZIP mixed with other files', async () => {
      await expect(readImportFiles([file('a.zip'), file('b.json', postman)])).rejects.toThrow('Cannot mix ZIP files');
    });

    it('refuses several ZIPs', async () => {
      await expect(readImportFiles([file('a.zip'), file('b.zip')])).rejects.toThrow('Multiple ZIP files selected');
    });

    it('collects the usable files when several are picked', async () => {
      const spec = file('openapi.json', openApi);
      const collection = file('postman.json', postman);

      const result = await readImportFiles([spec, file('notes.json', { hello: 'world' }), file('broken.json', '{ nope'), collection]);

      expect(result).toEqual({
        type: 'multiple',
        filesData: [
          { file: spec, data: openApi, type: 'openapi', filePath: '/files/openapi.json', rawContent: JSON.stringify(openApi) },
          { file: collection, data: postman, type: 'postman', filePath: '/files/postman.json', rawContent: undefined }
        ],
        skippedFileNames: ['notes.json', 'broken.json']
      });
    });

    it('leaves out the text of a Swagger 2.0 file when several are picked', async () => {
      const result = await readImportFiles([file('swagger.json', swagger), file('postman.json', postman)]);

      expect(result.filesData[0]).toMatchObject({ type: 'openapi', rawContent: undefined });
    });

    it('says when none of several files can be used', async () => {
      await expect(readImportFiles([file('a.json', {}), file('b.json', {})])).rejects.toThrow('No valid collections found');
    });
  });

  describe('readImportText', () => {
    const url = 'https://example.com/openapi.yaml';
    const fetchReturns = (body) => callIpc.mockResolvedValue(body);

    it('fetches a URL and keeps where it came from', async () => {
      fetchReturns(openApiYaml);

      await expect(readImportText(`  ${url}  `)).resolves.toEqual({
        type: 'collection',
        format: 'openapi',
        rawData: openApi,
        sourceUrl: url,
        rawContent: openApiYaml
      });
      expect(callIpc).toHaveBeenCalledWith('renderer:fetch-api-spec', url);
    });

    it.each([
      ['a malformed URL', 'http://'],
      ['a URL followed by more lines', `${url}\nhttps://example.com/other.yaml`]
    ])('refuses %s without fetching', async (_description, text) => {
      await expect(readImportText(text)).rejects.toThrow('Please enter a valid URL');
      expect(callIpc).not.toHaveBeenCalled();
    });

    it.each([
      ['the host cannot be found', 'getaddrinfo ENOTFOUND example.com', 'Could not find example.com. Check the address for a typo.'],
      ['the server answers with an error', 'Request failed with status code 404', 'example.com responded with 404.'],
      ['anything else goes wrong', 'socket hang up', 'Could not fetch a specification from example.com.']
    ])('says why the fetch failed when %s', async (_description, cause, message) => {
      callIpc.mockRejectedValue(new Error(`Error invoking remote method 'renderer:fetch-api-spec': Error: ${cause}`));

      await expect(readImportText(url)).rejects.toThrow(message);
    });

    it('says when a fetched document is in no format it knows', async () => {
      fetchReturns('{"hello":"world"}');

      await expect(readImportText(url)).rejects.toMatchObject({ code: 'unsupported-format', message: 'Unsupported collection format' });
    });

    it.each([
      ['a DOCTYPE', '<!DOCTYPE html>\n<html><body>definitions</body></html>'],
      ['an html root', '<html>definitions</html>'],
      ['a byte order mark and leading space', '\uFEFF\n  <!doctype HTML><title>Orders</title>'],
      ['markup that YAML cannot parse', '<!DOCTYPE html>\n<html>\n  <body>\n    key: [unclosed\n  </body>\n</html>']
    ])('says when a fetched document is a web page with %s', async (_description, body) => {
      fetchReturns(body);

      await expect(readImportText(url)).rejects.toMatchObject({ code: 'web-page', message: WEB_PAGE });
    });

    it('says when a fetched document is empty', async () => {
      fetchReturns('~');

      await expect(readImportText(url)).rejects.toThrow('Unsupported collection format');
    });

    it('says when a fetched document is neither a web page nor JSON or YAML', async () => {
      fetchReturns('key: [unclosed');

      await expect(readImportText(url)).rejects.toMatchObject({ code: 'unsupported-format' });
    });

    it('says a fetched workspace file is not a collection', async () => {
      fetchReturns(JSON.stringify(workspace));

      await expect(readImportText(url)).rejects.toMatchObject({ code: 'workspace-file', message: WORKSPACE_FILE });
    });

    it('says pasted workspace text is not a collection', async () => {
      await expect(readImportText(JSON.stringify(workspace))).rejects.toMatchObject({ code: 'workspace-file', message: WORKSPACE_FILE });
    });

    it('recognises a fetched OpenCollection document', async () => {
      fetchReturns(JSON.stringify(openCollection));

      await expect(readImportText(url)).resolves.toMatchObject({ type: 'collection', format: 'opencollection', sourceUrl: url });
    });

    it.each([
      ['Postman JSON', JSON.stringify(postman), postman, 'postman'],
      ['OpenAPI YAML', openApiYaml, openApi, 'openapi'],
      ['Swagger 2.0 JSON', JSON.stringify(swagger), swagger, 'openapi'],
      ['Insomnia v4 JSON', JSON.stringify(insomnia), insomnia, 'insomnia'],
      ['Insomnia v5 YAML', 'type: collection.insomnia.rest/5.0\nname: Orders\ncollection: []\n', { type: 'collection.insomnia.rest/5.0', name: 'Orders', collection: [] }, 'insomnia'],
      ['OpenCollection YAML', 'opencollection: 1.0.0\ninfo:\n  name: Orders\n', openCollection, 'opencollection'],
      ['Bruno JSON', JSON.stringify(brunoExport), brunoExport, 'bruno']
    ])('reads raw %s text without fetching', async (_description, text, data, format) => {
      await expect(readImportText(`\n${text}\n`)).resolves.toEqual({ type: 'collection', format, rawData: data });
      expect(callIpc).not.toHaveBeenCalled();
    });

    it.each([
      ['plain words', 'just some words'],
      ['broken YAML', 'info: [Orders'],
      ['JSON null', 'null']
    ])('says when raw text is not JSON or YAML: %s', async (_description, text) => {
      await expect(readImportText(text)).rejects.toThrow('Could not parse the text as JSON or YAML');
    });

    it('says when raw text is in no format it knows', async () => {
      await expect(readImportText('{"hello":"world"}')).rejects.toThrow('Unsupported collection format');
    });

    it('reads raw YAML whose every line is indented', async () => {
      const indentedYaml = openApiYaml.split('\n').map((line) => (line ? `  ${line}` : line)).join('\n');

      await expect(readImportText(`\n${indentedYaml}`)).resolves.toEqual({ type: 'collection', format: 'openapi', rawData: openApi });
    });

    it.each([
      ['on its own', wsdl],
      ['after an XML declaration and a comment', `<?xml version="1.0" encoding="UTF-8"?>\n<!-- Orders -->\n${wsdl}`],
      ['after a style sheet instruction and a DOCTYPE', `<?xml version="1.0"?>\n<?xml-stylesheet href="wsdl.xsl"?>\n<!DOCTYPE definitions>\n${wsdl}`],
      ['without a namespace prefix', '<definitions xmlns="http://schemas.xmlsoap.org/wsdl/"><types/></definitions>'],
      ['with an empty root', '<definitions xmlns="http://schemas.xmlsoap.org/wsdl/"/>']
    ])('reads raw WSDL %s as text', async (_description, text) => {
      await expect(readImportText(`\n  ${text}\n`)).resolves.toEqual({ type: 'collection', format: 'wsdl', rawData: text });
      expect(callIpc).not.toHaveBeenCalled();
    });

    it.each([
      ['a web page', '<html><body>definitions</body></html>'],
      ['XML whose root is not definitions', '<?xml version="1.0"?>\n<catalog><definitions/></catalog>'],
      ['XML that names definitions only in a comment', '<!-- <definitions> -->\n<catalog/>'],
      ['XML whose root only starts with definitions', '<definitionsList/>'],
      ['XML with a definitions root under another prefix', '<w:definitions xmlns:w="http://schemas.xmlsoap.org/wsdl/"/>'],
      ['XML with a thousand comments before its root', `${'<!-- note -->'.repeat(1000)}<catalog/>`]
    ])('says when raw XML is %s, not WSDL', async (_description, text) => {
      await expect(readImportText(text)).rejects.toMatchObject({ code: 'unsupported-format', message: 'Unsupported collection format' });
    });

    describe('with a Git link', () => {
      it.each([
        ['a GitHub repository page', 'https://github.com/acme/api', 'https://github.com/acme/api', ''],
        ['a GitHub folder page', 'https://github.com/acme/api/tree/main/collections', 'https://github.com/acme/api', 'main/collections'],
        ['a GitHub folder page on an encoded branch', 'https://github.com/acme/api/tree/feature%2Flogin/collections', 'https://github.com/acme/api', 'feature/login/collections'],
        ['a GitLab folder page', 'https://gitlab.com/acme/api/-/tree/main/collections', 'https://gitlab.com/acme/api', 'main/collections'],
        ['a Bitbucket folder page', 'https://bitbucket.org/acme/api/src/main/collections', 'https://bitbucket.org/acme/api', 'main/collections'],
        ['a GitHub link to opencollection.yml', 'https://github.com/acme/api/blob/main/orders/opencollection.yml', 'https://github.com/acme/api', 'main/orders'],
        ['an SCP-style link', 'git@github.com:acme/api.git', 'git@github.com:acme/api.git', ''],
        ['an ssh:// link', 'ssh://git@gitlab.com/acme/api.git', 'ssh://git@gitlab.com/acme/api.git', ''],
        ['a URL ending in .git', 'https://git.example.com/acme/api.git', 'https://git.example.com/acme/api.git', '']
      ])('sends %s to the Git page without fetching', async (_description, text, repositoryUrl, refPath) => {
        await expect(readImportText(`  ${text}\n`)).resolves.toEqual({ type: 'git-repository', url: repositoryUrl, refPath });
        expect(callIpc).not.toHaveBeenCalled();
      });

      it.each([
        ['a GitHub file link', 'https://github.com/acme/api/blob/main/specs/openapi.yaml', 'https://github.com/acme/api/raw/main/specs/openapi.yaml'],
        ['a GitLab file link', 'https://gitlab.com/acme/api/-/blob/main/specs/openapi.yaml', 'https://gitlab.com/acme/api/-/raw/main/specs/openapi.yaml'],
        ['a Bitbucket file link', 'https://bitbucket.org/acme/api/src/main/specs/openapi.yaml', 'https://bitbucket.org/acme/api/raw/main/specs/openapi.yaml']
      ])('imports %s through its raw URL', async (_description, text, rawUrl) => {
        fetchReturns(openApiYaml);

        await expect(readImportText(text)).resolves.toEqual({
          type: 'collection',
          format: 'openapi',
          rawData: openApi,
          sourceUrl: rawUrl,
          rawContent: openApiYaml
        });
        expect(callIpc).toHaveBeenCalledWith('renderer:fetch-api-spec', rawUrl);
      });

      it.each([
        ['a raw.githubusercontent.com link', 'https://raw.githubusercontent.com/acme/api/main/specs/openapi.yaml'],
        ['a GitHub /raw/ link', 'https://github.com/acme/api/raw/main/specs/openapi.yaml'],
        ['a GitLab /-/raw/ link', 'https://gitlab.com/acme/api/-/raw/main/specs/openapi.yaml']
      ])('fetches %s as it is', async (_description, text) => {
        fetchReturns(openApiYaml);

        await expect(readImportText(text)).resolves.toMatchObject({ type: 'collection', format: 'openapi', sourceUrl: text });
        expect(callIpc).toHaveBeenCalledWith('renderer:fetch-api-spec', text);
      });
    });
  });

  describe('readImportableFiles', () => {
    const readFiles = (texts) => callIpc.mockImplementation((_channel, { path }) =>
      path in texts ? Promise.resolve(texts[path]) : Promise.reject(new Error(`${path} isn’t a file Bruno can import`)));

    it('reads one file by its path', async () => {
      const text = JSON.stringify(openApi);
      callIpc.mockResolvedValue(text);

      await expect(readImportableFiles([{ path: '/work/openapi.json', name: 'openapi.json' }])).resolves.toEqual({
        type: 'collection',
        format: 'openapi',
        rawData: openApi,
        filePath: '/work/openapi.json',
        rawContent: text
      });
      expect(callIpc).toHaveBeenCalledWith('renderer:collection-search:read-importable-file', { path: '/work/openapi.json' });
    });

    it('reads a file with an upper case .JSON extension as JSON', async () => {
      callIpc.mockResolvedValue('{"openapi":"3.0.0","info":{"title":"A","title":"B","version":"1"},"paths":{}}');

      await expect(readImportableFiles([{ path: '/work/OPENAPI.JSON', name: 'OPENAPI.JSON' }])).resolves.toMatchObject({ type: 'collection', format: 'openapi' });
    });

    it('keeps the path of one YAML file', async () => {
      callIpc.mockResolvedValue(openApiYaml);

      await expect(readImportableFiles([{ path: '/work/openapi.yaml', name: 'openapi.yaml' }])).resolves.toEqual({
        type: 'collection',
        format: 'openapi',
        rawData: openApi,
        filePath: '/work/openapi.yaml',
        rawContent: openApiYaml
      });
    });

    it('hands a ZIP over by its path', async () => {
      zipKinds(['collection']);

      await expect(readImportableFiles([{ path: '/work/orders.zip', name: 'orders.zip' }])).resolves.toEqual({
        type: 'collection',
        format: 'bruno-zip',
        rawData: { zipFilePath: '/work/orders.zip', collectionName: 'orders' }
      });
    });

    it('hands a workspace export ZIP found in a folder over to the workspace import', async () => {
      zipKinds(['workspace']);

      await expect(readImportableFiles([{ path: '/work/petstore.zip', name: 'petstore.zip' }])).resolves.toEqual({
        type: 'workspace-zip',
        file: { name: 'petstore.zip', path: '/work/petstore.zip' }
      });
    });

    it('reads several files by their paths and skips the ones it cannot use', async () => {
      readFiles({
        '/work/openapi.yaml': openApiYaml,
        '/work/orders.json': JSON.stringify(postman),
        '/work/notes.json': '{"hello":"world"}'
      });

      const result = await readImportableFiles([
        { path: '/work/openapi.yaml', name: 'openapi.yaml' },
        { path: '/work/notes.json', name: 'notes.json' },
        { path: '/work/gone.json', name: 'gone.json' },
        { path: '/work/orders.json', name: 'orders.json' }
      ]);

      expect(result).toEqual({
        type: 'multiple',
        filesData: [
          { file: { name: 'openapi.yaml', type: '' }, data: openApi, type: 'openapi', filePath: '/work/openapi.yaml', rawContent: openApiYaml },
          { file: { name: 'orders.json', type: 'application/json' }, data: postman, type: 'postman', filePath: '/work/orders.json', rawContent: undefined }
        ],
        skippedFileNames: ['notes.json', 'gone.json']
      });
    });

    it('says when none of several files can be used', async () => {
      readFiles({ '/work/a.json': '{}' });

      await expect(readImportableFiles([
        { path: '/work/a.json', name: 'a.json' },
        { path: '/work/b.json', name: 'b.json' }
      ])).rejects.toThrow('No valid collections found');
    });
  });
});
