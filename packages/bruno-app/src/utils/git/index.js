import gitUrlParse from 'git-url-parse';

const isGitUrl = (str) => {
  try {
    const parsed = gitUrlParse(str);

    if (!parsed) {
      return false;
    }

    // Validate that it has the essential parts of a git URL and uses valid protocols.
    // A repository at the root of a self-hosted server has a name but no owner.
    const validProtocols = ['git', 'ssh', 'http', 'https'];
    return !!(
      parsed
      && parsed.name
      && parsed.source
      && validProtocols.includes(parsed.protocol)
    );
  } catch (error) {
    return false;
  }
};

export const getRepoNameFromUrl = (url) => {
  try {
    const parsedUrl = gitUrlParse(url);
    return parsedUrl.name;
  } catch (error) {
    throw new Error('Invalid Git URL');
  }
};

export const toSshRepositoryUrl = (url) => {
  if (typeof url !== 'string') {
    return null;
  }

  let parsedUrl;
  try {
    parsedUrl = new URL(url.trim());
  } catch {
    return null;
  }
  if (!['http:', 'https:'].includes(parsedUrl.protocol)) {
    return null;
  }

  const repositoryPath = parsedUrl.pathname.replace(/^\/+|\/+$/g, '');
  if (!repositoryPath) {
    return null;
  }

  const sshPath = repositoryPath.endsWith('.git') ? repositoryPath : `${repositoryPath}.git`;
  return `git@${parsedUrl.hostname}:${sshPath}`;
};

const SCP_STYLE_URL_PATTERN = /^(?:[^@/\s]+@)?([^:/\s]+):(?!\/\/)(.*)$/;
const HOSTING_DOMAIN_PATTERN = /^[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/i;

const isHttpsHost = (host) => HOSTING_DOMAIN_PATTERN.test(host) && !host.toLowerCase().split('.')[0].includes('ssh');

const readSshUrl = (url) => {
  if (url.startsWith('ssh://')) {
    try {
      const parsedUrl = new URL(url);
      return parsedUrl.port ? null : { host: parsedUrl.hostname, repositoryPath: parsedUrl.pathname };
    } catch {
      return null;
    }
  }
  const match = url.match(SCP_STYLE_URL_PATTERN);
  return match ? { host: match[1], repositoryPath: match[2] } : null;
};

export const toHttpsRepositoryUrl = (url) => {
  if (typeof url !== 'string') {
    return null;
  }

  const sshUrl = readSshUrl(url.trim());
  const repositoryPath = sshUrl?.repositoryPath.replace(/^\/+|\/+$/g, '');
  if (!repositoryPath || !isHttpsHost(sshUrl.host)) {
    return null;
  }

  const httpsPath = repositoryPath.endsWith('.git') ? repositoryPath : `${repositoryPath}.git`;
  return `https://${sshUrl.host}/${httpsPath}`;
};

const MISSING_HTTPS_CREDENTIALS_PATTERN = /could not read (?:Username|Password) for '[^']*': ([^\n]+)/i;

export const getMissingHttpsCredentialsReason = (gitErrorMessage) => {
  if (typeof gitErrorMessage !== 'string') {
    return null;
  }
  const match = gitErrorMessage.match(MISSING_HTTPS_CREDENTIALS_PATTERN);
  return match ? match[1] : null;
};

const SSH_ACCESS_ERROR_PATTERN = /permission denied \((publickey|keyboard-interactive|password)|sign_and_send_pubkey|no supported authentication methods|host key verification failed|no matching host key type found|cannot (?:run|spawn) ssh/i;
const CHANGED_HOST_KEY_PATTERN = /remote host identification has changed/i;

export const isSshAccessError = (gitErrorMessage) =>
  typeof gitErrorMessage === 'string' && SSH_ACCESS_ERROR_PATTERN.test(gitErrorMessage) && !CHANGED_HOST_KEY_PATTERN.test(gitErrorMessage);

export const containsGitHubToken = (remoteUrl) => {
  const GITHUB_TOKEN_REGEX = /(ghp_|gho_|ghu_|ghs_|ghr_)[A-Za-z0-9_]{30,}/;
  return GITHUB_TOKEN_REGEX.test(remoteUrl);
};

export const getSafeGitRemoteUrls = (remotes = []) => {
  const remoteUrls = remotes
    ?.map((remote) => remote?.refs?.fetch)
    ?.filter((url) => typeof url === 'string' && url?.trim()?.length > 0);

  const safeRemoteUrls = remoteUrls
    ?.filter((remoteUrl) => !containsGitHubToken(remoteUrl));
  return safeRemoteUrls || [];
};

const URL_WITH_SCHEME = /^([a-z][a-z0-9+.-]*):\/\/([^/?#]*)/i;
const SCP_LIKE_URL = /^([^@/\s]+)@[^:/\s]+:/;

const TOKEN_PREFIX = /^(ghp_|gho_|ghu_|ghs_|ghr_|github_pat_|glpat-|gldt-|ATBB|ATATT)/;
const MIN_TOKEN_LENGTH = 30;

const isCredentialUser = (userInfo) => userInfo.includes(':') || TOKEN_PREFIX.test(userInfo) || userInfo.length >= MIN_TOKEN_LENGTH;

// git still reads a user from URLs with a missing or extra slash, like https:/token@host
const hasParsedNonSshUser = (url) => {
  try {
    const { user, protocol } = gitUrlParse(url);
    return Boolean(user) && protocol !== 'ssh';
  } catch {
    return false;
  }
};

export const hasUrlCredentials = (url) => {
  if (!url || typeof url !== 'string') {
    return false;
  }
  const trimmedUrl = url.trim();
  const schemeMatch = URL_WITH_SCHEME.exec(trimmedUrl);
  if (schemeMatch) {
    const authority = schemeMatch[2];
    const atIndex = authority.lastIndexOf('@');
    if (atIndex !== -1) {
      return isCredentialUser(authority.slice(0, atIndex));
    }
  } else {
    const scpMatch = SCP_LIKE_URL.exec(trimmedUrl);
    if (scpMatch && isCredentialUser(scpMatch[1])) {
      return true;
    }
  }
  return hasParsedNonSshUser(trimmedUrl);
};

export const isGitRepositoryUrl = (url) => {
  try {
    if (!url || typeof url !== 'string') {
      return false;
    }

    // First try the URL as-is
    if (isGitUrl(url)) {
      return true;
    }

    return false;
  } catch {
    return false;
  }
};

export const GIT_HOST_LINK = Object.freeze({
  REPOSITORY: 'repository',
  FILE: 'file'
});

const NON_HTTP_GIT_URL = /^(?:ssh|git):\/\//i;
const GIT_REPOSITORY_PATH = /\.git\/?$/i;
const IMPORTABLE_FILE = /\.(json|ya?ml|wsdl|xml)$/i;
const COLLECTION_ROOT_FILES = ['opencollection.yml', 'bruno.json'];
const GITHUB_HOSTS = ['github.com', 'www.github.com'];
const GITLAB_HOSTS = ['gitlab.com'];
const BITBUCKET_HOSTS = ['bitbucket.org', 'www.bitbucket.org'];

const decodeSegment = (segment) => {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
};

// refPath is decoded, so an encoded branch like feature%2Flogin can be matched against the listed branch names.
const repositoryLink = (url, refPath = []) => ({ type: GIT_HOST_LINK.REPOSITORY, url, refPath: refPath.map(decodeSegment).join('/') });

const fileLink = (url) => ({ type: GIT_HOST_LINK.FILE, url });

const lastFileName = (segments) => decodeSegment(segments[segments.length - 1]);

// A repository's own collection file means "clone this repository", not "import this file".
const isCollectionRootFile = (segments) => COLLECTION_ROOT_FILES.includes(lastFileName(segments));

// A blob link names a ref and then a file, so it needs at least two segments.
const readBlobLink = (repositoryUrl, refPath, toRawUrl) => {
  if (refPath.length < 2) {
    return null;
  }
  return isCollectionRootFile(refPath) ? repositoryLink(repositoryUrl, refPath.slice(0, -1)) : fileLink(toRawUrl(refPath.join('/')));
};

// Raw links keep the segments as pasted, so encoded branch or file names reach the host unchanged.
const readGitHubLink = ([owner, repo, ...rest]) => {
  if (!repo) {
    return null;
  }
  const repositoryUrl = `https://github.com/${owner}/${repo}`;
  const [view, ...refPath] = rest;
  if (!view) {
    return repositoryLink(repositoryUrl);
  }
  if (refPath.length === 0) {
    return null;
  }
  if (view === 'tree') {
    return repositoryLink(repositoryUrl, refPath);
  }
  if (view === 'blob') {
    return readBlobLink(repositoryUrl, refPath, (rawPath) => `${repositoryUrl}/raw/${rawPath}`);
  }
  return null;
};

const readGitLabLink = (segments) => {
  const separatorIndex = segments.indexOf('-');
  const projectSegments = separatorIndex === -1 ? segments : segments.slice(0, separatorIndex);
  if (projectSegments.length < 2) {
    return null;
  }
  const repositoryUrl = `https://gitlab.com/${projectSegments.join('/')}`;
  if (separatorIndex === -1) {
    return repositoryLink(repositoryUrl);
  }
  const [view, ...refPath] = segments.slice(separatorIndex + 1);
  if (refPath.length === 0) {
    return null;
  }
  if (view === 'tree') {
    return repositoryLink(repositoryUrl, refPath);
  }
  if (view === 'blob') {
    return readBlobLink(repositoryUrl, refPath, (rawPath) => `${repositoryUrl}/-/raw/${rawPath}`);
  }
  return null;
};

// Bitbucket uses the same /src/ link for files and folders, so only an importable file extension marks a file.
const readBitbucketLink = ([workspace, repo, ...rest]) => {
  if (!repo) {
    return null;
  }
  const repositoryUrl = `https://bitbucket.org/${workspace}/${repo}`;
  const [view, ...refPath] = rest;
  if (!view) {
    return repositoryLink(repositoryUrl);
  }
  if (view !== 'src' || refPath.length === 0) {
    return null;
  }
  if (isCollectionRootFile(refPath)) {
    return repositoryLink(repositoryUrl, refPath.slice(0, -1));
  }
  if (IMPORTABLE_FILE.test(lastFileName(refPath))) {
    return fileLink(`${repositoryUrl}/raw/${refPath.join('/')}`);
  }
  return repositoryLink(repositoryUrl, refPath);
};

const GIT_HOST_READERS = [
  [GITHUB_HOSTS, readGitHubLink],
  [GITLAB_HOSTS, readGitLabLink],
  [BITBUCKET_HOSTS, readBitbucketLink]
];

const readHttpLink = (text) => {
  let parsedUrl;
  try {
    parsedUrl = new URL(text);
  } catch {
    return null;
  }
  if (!['http:', 'https:'].includes(parsedUrl.protocol)) {
    return null;
  }
  if (GIT_REPOSITORY_PATH.test(parsedUrl.pathname)) {
    return repositoryLink(text);
  }
  const hostReader = GIT_HOST_READERS.find(([hosts]) => hosts.includes(parsedUrl.hostname));
  if (!hostReader) {
    return null;
  }
  const [, readHostLink] = hostReader;
  return readHostLink(parsedUrl.pathname.split('/').filter(Boolean));
};

/**
 * Reads a pasted Git link: a repository (or a folder or collection file in it) to clone, or a file to import through its raw URL.
 * For a repository, refPath is the ref and folder from the link ("main/collections/api"), or '' when the link names neither.
 * Raw file links and other URLs give null, so they are fetched as they are.
 * @param {string} text
 * @returns {{ type: 'repository', url: string, refPath: string } | { type: 'file', url: string } | null}
 */
export const parseGitHostLink = (text) => {
  if (typeof text !== 'string' || !text || /\s/.test(text)) {
    return null;
  }
  if (NON_HTTP_GIT_URL.test(text) || SCP_LIKE_URL.test(text)) {
    return isGitRepositoryUrl(text) ? repositoryLink(text) : null;
  }
  return readHttpLink(text);
};

const NO_GIT_REF_PATH = Object.freeze({ branch: '', folderPath: '' });

/**
 * Splits a link's refPath into a branch and a folder. Branch names can contain "/", so the longest listed branch
 * that the refPath starts with wins. An unlisted ref (a tag, a commit, or branches not listed) leaves the branch
 * to the repository default and takes the first segment as the ref.
 * @param {string} refPath
 * @param {string[]} branches
 * @returns {{ branch: string, folderPath: string }}
 */
export const resolveGitRefPath = (refPath, branches) => {
  if (!refPath) {
    return NO_GIT_REF_PATH;
  }
  const branch = branches
    .filter((name) => refPath === name || refPath.startsWith(`${name}/`))
    .reduce((longest, name) => (name.length > longest.length ? name : longest), '');
  if (branch) {
    return { branch, folderPath: refPath.slice(branch.length + 1) };
  }
  return { branch: '', folderPath: refPath.split('/').slice(1).join('/') };
};

export const isPasteIntoUrlHost = ({ value, selectionStart, pastedText }) => {
  if (typeof value !== 'string' || typeof pastedText !== 'string' || pastedText.includes('/')) {
    return false;
  }
  const trimmedValue = value.trimStart();
  const match = URL_WITH_SCHEME.exec(trimmedValue);
  if (!match) {
    return false;
  }
  const hostStart = value.length - trimmedValue.length + match[1].length + '://'.length;
  const hostEnd = hostStart + match[2].length;
  return selectionStart >= hostStart && selectionStart <= hostEnd;
};
