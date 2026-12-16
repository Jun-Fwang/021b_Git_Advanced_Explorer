import type { TransferProgress } from '../core/fs';

interface Props {
  label: string;
  progress: TransferProgress | null;
  cancelling: boolean;
  onCancel: () => void;
}

/** Progress window of a copy or move (PRD F-19); 취소 stops it after the current file. */
export function TransferDialog({ label, progress, cancelling, onCancel }: Props) {
  const total = progress?.total ?? 0;
  const done = progress?.done ?? 0;
  const percent = total > 0 ? Math.min(100, Math.round((done / total) * 100)) : null;
  return (
    <div className="dialog-backdrop">
      <div className="dialog transfer" role="dialog" aria-label="파일 작업 진행">
        <h2>{label}</h2>
        <div
          className={`progress${percent === null ? ' unknown' : ''}`}
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percent ?? undefined}
        >
          <div style={{ width: percent === null ? undefined : `${percent}%` }} />
        </div>
        <p className="transfer-detail">
          {total > 0 ? `${done.toLocaleString()} / ${total.toLocaleString()}개 파일` : done ? `${done}개 파일` : ''}
          {progress?.current && <span title={progress.current}> · {progress.current}</span>}
        </p>
        <button autoFocus disabled={cancelling} onClick={onCancel}>
          {cancelling ? '취소하는 중…' : '취소'}
        </button>
      </div>
    </div>
  );
}
