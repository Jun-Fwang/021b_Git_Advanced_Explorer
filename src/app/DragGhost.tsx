import { baseName } from '../core/fs';
import { useDragState } from './dragging';

/** The label that follows the mouse while files or a tab are dragged inside the window. */
export function DragGhost() {
  const { item, x, y, copy, over } = useDragState();
  if (!item || item.kind === 'outside') return null;
  let text: string;
  if (item.kind === 'tab') text = '탭 옮기기';
  else {
    const what = item.paths.length === 1 ? baseName(item.paths[0]) : `${item.paths.length}개 항목`;
    text = `${what} ${copy ? '복사' : '이동'}`;
  }
  return (
    <div className={`drag-ghost${over ? '' : ' nowhere'}`} style={{ left: x + 14, top: y + 12 }} aria-hidden>
      {text}
    </div>
  );
}
