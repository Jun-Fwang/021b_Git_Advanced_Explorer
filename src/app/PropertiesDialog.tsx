import { useEffect, useState } from 'react';
import { formatBytes, formatDate, typeLabel } from '../core/entries';
import { parentPath, type FolderSize, type Properties } from '../core/fs';
import { getMemo } from '../core/memos';
import { useExplorer } from './context';
import { errorText } from './platform';

/** Alt+Enter / 속성: name, place, size, dates and attributes of one item (PRD F-18, as in 021). */
export function PropertiesDialog({ path, onClose }: { path: string; onClose: () => void }) {
  const { fs, memos } = useExplorer();
  const [props, setProps] = useState<Properties | null>(null);
  const [total, setTotal] = useState<FolderSize | 'busy' | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let live = true;
    fs.properties(path).then(
      (p) => {
        if (!live) return;
        setProps(p);
        if (!p.isDir) return;
        setTotal('busy');
        fs.folderSize(path).then(
          (s) => live && setTotal(s),
          () => live && setTotal(null),
        );
      },
      (e) => live && setError(errorText(e)),
    );
    return () => {
      live = false;
      void fs.cancelSizes();
    };
  }, [fs, path]);

  const bytes = (n: number) => `${formatBytes(n)} (${n.toLocaleString()} 바이트)`;
  const rows: [string, string][] = props
    ? [
        ['이름', props.name],
        ['종류', typeLabel({ name: props.name, isDir: props.isDir })],
        ['위치', parentPath(props.path) ?? props.path],
        [
          '크기',
          props.isDir ? (total === 'busy' ? '계산 중…' : total ? bytes(total.bytes) : '알 수 없음') : bytes(props.size),
        ],
        ...(props.isDir && total && total !== 'busy'
          ? ([
              [
                '내용',
                `파일 ${total.files.toLocaleString()}개, 폴더 ${(total.folders - 1).toLocaleString()}개${
                  total.errors ? ` (읽지 못한 항목 ${total.errors}개)` : ''
                }`,
              ],
            ] as [string, string][])
          : []),
        ['만든 날짜', formatDate(props.created)],
        ['수정한 날짜', formatDate(props.modified)],
        ['액세스한 날짜', formatDate(props.accessed)],
        [
          '특성',
          [props.readonly && '읽기 전용', props.hidden && '숨김', props.system && '시스템']
            .filter(Boolean)
            .join(', ') || '없음',
        ],
        ['메모', getMemo(memos, props.path) || '없음'],
      ]
    : [];

  return (
    <div className="dialog-backdrop" onMouseDown={onClose}>
      <div
        className="dialog properties"
        role="dialog"
        aria-label="속성"
        onMouseDown={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === 'Escape' || e.key === 'Enter') onClose();
        }}
      >
        <h2>{props ? `${props.name} 속성` : '속성'}</h2>
        {error ? (
          <p>{error}</p>
        ) : (
          <table>
            <tbody>
              {rows.map(([label, value]) => (
                <tr key={label}>
                  <th scope="row">{label}</th>
                  <td>{value}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <button autoFocus onClick={onClose}>
          확인
        </button>
      </div>
    </div>
  );
}
