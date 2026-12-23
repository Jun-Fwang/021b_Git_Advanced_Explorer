/** F1 / Help → 단축키: every key the explorer knows. */
const SHORTCUTS: [string, string][] = [
  ['Enter / 더블클릭', '열기'],
  ['Ctrl+더블클릭', 'Windows 탐색기에서 보기'],
  ['BackSpace, Alt+←', '뒤로'],
  ['Alt+→', '앞으로'],
  ['Alt+↑', '상위 폴더'],
  ['→ / ← (폴더에서)', '그 자리에서 펼치기 / 접기'],
  ['Ctrl+[ / Ctrl+]', '폴더 모두 접기 / 한 단계 더 펼치기'],
  ['Ctrl+L', '주소 칸으로'],
  ['Ctrl+F', '이름 필터로'],
  ['Tab', '다음 패널로 (왼쪽 위 → 오른쪽 위 → 왼쪽 아래 → 오른쪽 아래)'],
  ['Ctrl+T / Ctrl+W', '새 탭 / 탭 닫기'],
  ['Ctrl+Tab', '다음 탭'],
  ['Ctrl+D', '창 1개 ↔ 마지막 분할 모양 (처음에는 좌우 2분할)'],
  ['Ctrl+Alt+1 / 2 / 3 / 4', '창 1개 / 좌우 2분할 / 상하 2분할 / 4분할'],
  ['Ctrl+H', '숨김 파일 표시'],
  ['Ctrl+C / Ctrl+X / Ctrl+V', '복사 / 잘라내기 / 붙여넣기'],
  ['끌어다 놓기 (Ctrl 누르면 복사)', '이동'],
  ['F2', '이름 바꾸기'],
  ['F3', '메모 편집'],
  ['Alt+Enter', '속성'],
  ['Delete', '휴지통으로 삭제'],
  ['Ctrl+Shift+N', '새 폴더'],
  ['Ctrl+Shift+C', '전체 경로 복사'],
  ['Ctrl+A', '모두 선택'],
  ['Ctrl+휠, Ctrl++ / Ctrl+- / Ctrl+0', '확대 / 축소 / 원래 크기'],
  ['F5', '새로 고침'],
  ['열 머리글 더블클릭 / 끌기', '열 너비 맞춤 / 열 순서 바꾸기'],
  ['패널 경계 끌기 (더블클릭은 반반)', '패널 너비 조절'],
];

export function ShortcutsDialog({ onClose }: { onClose: () => void }) {
  return (
    <div className="dialog-backdrop" onMouseDown={onClose}>
      <div
        className="dialog"
        role="dialog"
        aria-label="단축키"
        onMouseDown={(e) => e.stopPropagation()}
        onKeyDown={(e) => e.key === 'Escape' && onClose()}
      >
        <h2>단축키</h2>
        <table>
          <tbody>
            {SHORTCUTS.map(([key, what]) => (
              <tr key={key}>
                <td>
                  <kbd>{key}</kbd>
                </td>
                <td>{what}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <button autoFocus onClick={onClose}>
          닫기
        </button>
      </div>
    </div>
  );
}
