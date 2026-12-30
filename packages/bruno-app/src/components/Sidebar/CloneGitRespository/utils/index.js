import { toPathKey } from 'providers/ReduxStore/slices/open-collection-modal/collection-paths';

/**
 * Pathnames of the scanned collections that are the folder itself or inside it.
 * @param {Array<{ pathname: string }>} collections
 * @param {string} folderPath
 * @returns {string[]}
 */
export const getCollectionPathsInFolder = (collections, folderPath) => {
  const folderKey = toPathKey(folderPath);
  return collections
    .filter(({ pathname }) => {
      const key = toPathKey(pathname);
      return key === folderKey || key.startsWith(`${folderKey}/`);
    })
    .map(({ pathname }) => pathname);
};
