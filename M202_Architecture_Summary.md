# Advance Explorer 구조 요약

> 처음 파악하거나 고칠 곳을 찾을 때 보는 안내서입니다. 자세한 흐름은 [M201_Architecture.md](M201_Architecture.md).

## 한눈에 보기

Tauri 2 데스크톱 앱입니다. 화면은 React(WebView2), 디스크 작업은 Rust 가 합니다. 브라우저(`pnpm dev`)에서는 Rust 대신 메모리 데모 디스크로 같은 화면이 돌아갑니다.

```text
src/App.tsx            시작(드라이브·저장된 탭 읽기), 전역 단축키, 자동 업데이트 확인
 ├─ app/MenuBar        파일·보기·도움말 메뉴
 ├─ app/Sidebar        빠른 이동·즐겨찾기·드라이브
 └─ app/Panel ×2       탭(TabBar) + 주소·필터 + 파일 목록(FileList)
src/core/              화면 없는 로직 (테스트 있음)
 ├─ workspace.ts       패널·탭·방문 기록 상태 변경 (reducer)
 ├─ entries.ts         정렬·필터·목록 줄(buildRows)·크기/날짜 표시·겹치는 이름 번호
 ├─ columns.ts         열 순서·너비 (F-13)
 ├─ layout.ts          왼쪽 목록 너비·패널 나눔 비율 (V-7)
 ├─ undo.ts            실행 취소 단계 (F-9)
 ├─ memos.ts           메모, 이름 바꾸기·이동 때 따라가기 (F-10)
 ├─ favorites.ts       즐겨찾기 (S-2)
 ├─ tabGroups.ts       탭 그룹 = 패널 4개·창 나누기 모양 워크스페이스 (S-6, V-11)
 ├─ import021.ts       021 설정 파일 읽기·합치기 (U-4)
 └─ fs/                FileSystem 인터페이스, tauriFs(Rust 명령), memoryFs(데모 디스크), 경로 함수
src-tauri/src/
 ├─ lib.rs             Tauri 명령 등록, 플러그인(dialog, opener, updater)
 ├─ fs_ops.rs          목록·드라이브·새 폴더·이름 바꾸기·복사·이동·폴더 크기·속성·021 설정 읽기 (테스트 있음), 휴지통은 trash 크레이트
 ├─ archive.rs         ZIP 압축·풀기 (zip 크레이트, F-11)
 ├─ watch.rs           폴더 감시 (notify 크레이트, F-14)
 ├─ icons.rs           Windows 아이콘 → PNG (windows-sys·png, V-10)
 └─ open_with.rs       "연결 프로그램" 창 (SHOpenWithDialog, F-23)
```

## 역할 분담

| 코드 | 하는 일 |
|---|---|
| `App.tsx` | 드라이브·홈 폴더를 읽고 저장된 작업 공간을 복원. 작업 공간·설정·클립보드·새로 고침 신호를 `ExplorerContext` 로 나눠 줌 |
| `app/FileList.tsx` | 한 폴더의 목록. 선택·커서(경로로 기억)·키·끌어다 놓기·오른쪽 클릭 메뉴·이름 바꾸기·가상 스크롤 |
| `app/Panel.tsx` | 활성 탭의 주소 칸·이동 버튼·이름 필터 |
| `app/TabBar.tsx` | 탭 클릭·닫기·끌어 옮기기 |
| `app/ColumnHeader.tsx` | 열 머리글: 클릭 정렬, 오른쪽 끝 끌어 너비, 더블클릭 너비 맞춤, 끌어 순서 바꾸기 (F-13) |
| `app/Splitters.tsx` | 왼쪽 목록 끝과 두 패널 사이 경계 끌기 (V-7) |
| `app/PropertiesDialog.tsx` | 속성 창 (F-18) |
| `app/dragging.ts`, `app/DragGhost.tsx` | 마우스로 끌기(파일·탭), 창 밖으로 내보내기·탐색기에서 받기 (F-17) |
| `app/context.ts` | 공유 상태 타입, 메뉴 → 파일 목록 명령(`sendListCommand`) |
| `app/updater.ts` | GitHub Releases 의 `latest.json` 확인 → 설치 |
| `app/TransferDialog.tsx` | 복사·이동 진행 창과 취소 (`App.runTransfer` 가 띄움) |
| `app/ViewErrorBoundary.tsx` | 화면 일부 오류를 그 부분에 가둠 (802 와 같음) |
| `core/zoom.ts` | 확대·축소 단계 (802 와 같음) |
| `core/workspace.ts` | `reduce(workspace, action)`: navigate·back·forward·newTab·closeTab·moveTab·toggleRight… |
| `core/fs/memoryFs.ts` | 브라우저 데모·e2e 용 디스크 (C:\, D:\) |
| `src-tauri/src/fs_ops.rs` | 실제 디스크 작업. 링크 반복을 건너뛰는 복사(`Walker`), 진행·취소(`Progress`), 드라이브 이름 |
| `src-tauri/src/lib.rs` | 명령 등록. 느린 작업은 `spawn_blocking`, 진행은 `Channel`, 취소는 `CancelFlag` |

## 저장되는 데이터

WebView localStorage: `advexp.workspace`(열린 탭·탭 이름), `advexp.settings`(테마·숨김 파일·정렬·확대 배율·열·패널 너비), `advexp.favorites`, `advexp.memos`, `advexp.imported021`. 021 의 `~\.Advance_Explorer` 는 읽기만 한다.

## 빌드·배포

- `pnpm tauri build` → `src-tauri/target/release/bundle/nsis/*-setup.exe`
- 태그 `v*` push → `.github/workflows/release.yml` 이 설치 파일·`.sig`·`latest.json`·포터블 exe 를 릴리스에 올림
- 설치한 앱은 `tauri.conf.json` 의 `plugins.updater.endpoints` 에서 새 버전을 확인
