import { baseName } from '../core/fs';
import { groupName, placeGroup } from '../core/tabGroups';
import { useExplorer } from './context';
import { useDragState } from './dragging';

/** The label that follows the mouse while files or a tab are dragged inside the window. */
export function DragGhost() {
  const { item, x, y, copy, over } = useDragState();
  const { groups } = useExplorer();
  if (!item || item.kind === 'outside') return null;
  const box = placeGroup(over?.startsWith('p:') ? over.slice(2) : null);
  let text: string;
  if (item.kind === 'tab') {
    text = box >= 0 ? `${groupName(groups, box)}에 추가` : over === 'p:favorites' ? '즐겨찾기에 추가' : '탭 옮기기';
  } else if (item.kind === 'group') {
    text = box >= 0 ? `${item.label} → ${groupName(groups, box)}` : `${item.label} 탭으로 열기`;
  } else {
    const what = item.paths.length === 1 ? baseName(item.paths[0]) : `${item.paths.length}개 항목`;
    text = `${what} ${copy ? '복사' : '이동'}`;
  }
  return (
    <div className={`drag-ghost${over ? '' : ' nowhere'}`} style={{ left: x + 14, top: y + 12 }} aria-hidden>
      {text}
    </div>
  );
}
