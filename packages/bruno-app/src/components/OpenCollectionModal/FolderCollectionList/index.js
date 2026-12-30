import { useMemo } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { IconFolder } from '@tabler/icons';
import { closeOpenCollectionModal, openCollectionsFromModal } from 'providers/ReduxStore/slices/open-collection-modal/actions';
import { countOf } from 'providers/ReduxStore/slices/open-collection-modal/folder-results';
import { selectHomePath } from 'providers/ReduxStore/slices/open-collection-modal/selectors';
import CollectionList from '../CollectionList';
import EmptyState from '../EmptyState';

const byPath = (a, b) => a.path.localeCompare(b.path);

const FolderCollectionList = ({ result, testIdPrefix }) => {
  const dispatch = useDispatch();
  const homePath = useSelector(selectHomePath);
  const foundCollections = useMemo(() => [...result.collections].sort(byPath), [result]);

  if (foundCollections.length === 0) {
    return <EmptyState icon={IconFolder} title="No collections found in this folder" data-testid={`${testIdPrefix}-empty`} />;
  }
  return (
    <CollectionList
      key={result.id}
      collections={foundCollections}
      homePath={homePath}
      initialSelectedPaths={result.preselect}
      searchPlaceholder={`Search ${countOf(foundCollections.length, 'collection')}`}
      autoFocusSearch={false}
      showSelectAll
      testIdPrefix={testIdPrefix}
      onOpen={(paths) => dispatch(openCollectionsFromModal(paths))}
      onCancel={() => dispatch(closeOpenCollectionModal())}
    />
  );
};

export default FolderCollectionList;
