# Advance Explorer

왼쪽·오른쪽 **두 화면**에 폴더를 **탭**으로 여러 개 열어 두고 파일을 관리하는 가벼운 Windows 파일 탐색기입니다.
[021_Git_Advanced_Explorer](https://github.com/Jun-Fwang/021_Git_Advanced_Explorer)를 Tauri 2 + React 로 새로 만들고 있습니다 (지금 1단계, [진행 계획](M204_Plan.md)).

- 설치 파일 약 5MB, 설치하면 **새 버전이 나올 때 자동으로 업데이트**됩니다.
- Windows 10/11 64비트. 다른 프로그램을 설치할 필요가 없습니다 (Windows 에 들어 있는 WebView2 사용).

## 설치

1. 오른쪽 **Releases**에서 최신 버전의 `…_x64-setup.exe`를 내려받아 실행합니다.
   - 이 레포를 받아 두었다면 `AdvanceExplorer_Install.bat`을 더블클릭해도 됩니다.
2. "Windows의 PC 보호" 창이 뜨면 **추가 정보 → 실행**을 누릅니다. 코드 서명 인증서가 없는 프로그램이라 나오는 경고입니다.
3. 관리자 권한 없이 사용자 폴더에 설치되고, 시작 메뉴에 **Advance Explorer**가 생깁니다.

설치한 앱은 시작할 때 새 버전이 있는지 확인하고, 있으면 업데이트할지 묻습니다. 메뉴 **도움말 → 업데이트 확인**으로 직접 확인할 수도 있습니다.

**설치 없이 쓰기**: `AdvanceExplorer_Run.bat`을 실행하면 최신 포터블 exe를 레포의 `portable\` 폴더에 받아 바로 실행합니다. 포터블은 자동 업데이트를 하지 않고, bat 을 다시 실행할 때 최신 버전을 받습니다.

## 처음 써 보기

- **화면 구성**: 왼쪽에 빠른 이동과 드라이브, 가운데와 오른쪽에 파일 패널 두 개. 처음에는 왼쪽에 `C:\`, 오른쪽에 `D:\`(없으면 사용자 폴더)가 열립니다.
- **폴더 이동**: 더블클릭이나 `Enter`로 들어가고, `BackSpace`로 이전 폴더로. 주소 칸에 경로를 입력해도 됩니다.
- **탭**: `Ctrl + T`로 새 탭. 탭을 끌어서 순서를 바꾸거나 반대쪽 패널로 옮깁니다. 가운데 클릭으로 닫습니다.
- **옮기기·복사**: 파일을 반대쪽 패널로 끌어다 놓으면 이동, `Ctrl`을 누른 채 놓으면 복사. `Ctrl + C` / `Ctrl + X` / `Ctrl + V`도 됩니다. Windows 탐색기·바탕 화면으로 끌어 내보내거나 탐색기에서 끌어 오면 복사됩니다.
- **삭제**: `Delete`는 Windows **휴지통**으로 보냅니다. 휴지통에서 되살릴 수 있습니다.
- **오래 걸리는 복사·이동**은 진행 창이 뜨고 **취소**할 수 있습니다.
- **폴더 펼치기**: 폴더 이름 옆 ▶ 또는 `→`로 그 자리에서 펼치고 `←`로 접습니다. `Ctrl + [` 모두 접기, `Ctrl + ]` 한 단계 더 펼치기.
- **화면 크기**: `Ctrl + 마우스 휠` 또는 `Ctrl + +` / `Ctrl + -`, 원래대로는 `Ctrl + 0`.
- 열어 둔 탭과 보기 설정은 다음 실행 때 그대로 열립니다.
- 전체 단축키는 `F1` 또는 메뉴 **도움말 → 단축키**.

| 키 | 동작 |
|---|---|
| `Ctrl + T` / `Ctrl + W` | 새 탭 / 탭 닫기 |
| `Tab` | 반대쪽 패널로 |
| `F2` | 이름 바꾸기 |
| `Delete` | 휴지통으로 삭제 |
| `Ctrl + Shift + N` | 새 폴더 |
| `Ctrl + Shift + C` | 전체 경로 복사 |
| `Ctrl + D` | 오른쪽 패널 표시 |
| `Ctrl + H` | 숨김 파일 표시 (Windows 숨김 속성이 있는 항목) |
| `F5` | 새로 고침 |

021 에 있던 메모, 실행 취소, 즐겨찾기 추가, ZIP, 폴더 크기 계산 등은 2단계에서 옮깁니다 ([이식 표](M204_Plan.md)).

## 지우기

Windows **설정 → 앱 → 설치된 앱**에서 Advance Explorer 를 제거합니다.

## 개발자용

개발 환경·빌드·릴리스는 [S301_Environment_Setup.md](S301_Environment_Setup.md), 구조는 [M202_Architecture_Summary.md](M202_Architecture_Summary.md).

## 라이선스

[MIT](LICENSE). [Tauri](https://tauri.app)(MIT/Apache-2.0), [React](https://react.dev)(MIT), [TanStack Virtual](https://tanstack.com/virtual)(MIT), [trash](https://github.com/Byron/trash-rs)(MIT) 를 사용합니다.
