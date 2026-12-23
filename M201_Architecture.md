# Advance Explorer 구조

> 요약은 [M202_Architecture_Summary.md](M202_Architecture_Summary.md). 기능 ID 는 [M205_PRD.md](M205_PRD.md).

## 1. 세 층

| 층 | 위치 | 원칙 |
|---|---|---|
| 화면 | `src/App.tsx`, `src/app/` | React. 디스크는 `FileSystem` 인터페이스로만 만진다 |
| 로직 | `src/core/` | 화면·디스크 없이 테스트할 수 있는 순수 함수 (Vitest) |
| 디스크 | `src-tauri/src/` | Rust 명령. 경로를 그대로 받는다 (탐색기라 범위 제한이 없다) |

`src/core/fs/index.ts` 가 데스크톱이면 `tauriFs`, 브라우저면 `memoryFs` 를 고른다. 디스크를 바꾸는 기능을 더할 때는 `types.ts` 의 `FileSystem` 에 넣고 두 구현을 다 채운다.

## 2. 상태

- **작업 공간** (`core/workspace.ts`): 두 패널, 패널마다 탭 목록과 활성 탭, 탭마다 방문 기록(`history`, `index`). `App` 의 `useReducer(reduce)` 가 갖고 있다. 바뀔 때마다 `toSaved` 로 열린 폴더만 localStorage 에 저장하고, 시작할 때 `fromSaved` 로 복원한다(망가진 값은 기본값).
- **설정** (`app/settings.ts`): 테마·숨김 파일·정렬·배율, 열 순서·너비(`core/columns.ts`, F-13), 왼쪽 목록 너비·패널 나눔 비율(`core/layout.ts`, V-7). 망가진 값은 항목마다 기본값.
- **열** (`ColumnHeader`, F-13): 열 너비는 고정 px 이고 오른쪽에 빈 칸(`1fr`)이 붙는다 (Windows 탐색기·021 처럼). 넓으면 목록이 옆으로 스크롤되고 머리글이 따라간다. 머리글과 행은 `.file-list-wrap` 의 CSS 변수 `--cols` 로 같은 격자를 쓰고, 끄는 동안은 이 변수만 바꿔 다시 그리지 않는다. 더블클릭 맞춤은 목록 전체 행(펼친 폴더 포함)의 글자 폭을 canvas `measureText` 로 잰다. 더블클릭의 첫 클릭이 바꾼 정렬은 되돌린다 (021 과 같음). 패널 경계(`Splitters`, V-7)도 끄는 동안은 `grid-template-columns` 만 바꾸고 놓을 때 설정에 저장한다.
- **클립보드**: Ctrl+C/X 로 표시한 경로와 방식. 앱 안에서만 쓴다 (Windows 클립보드와 주고받기는 3단계).
- **새로 고침 신호** (`refreshKey`): 파일 작업 뒤, F5, 창이 다시 활성화될 때, 폴더 감시가 바뀜을 알릴 때 1씩 오르고, 모든 `FileList` 가 폴더를 다시 읽는다.
- **폴더 감시** (F-14): 각 `FileList` 가 보여 주는 폴더(지금 폴더 + 펼친 폴더)를 `showDirs` 로 `App` 에 알리고, `App` 이 두 패널 것을 합쳐 `fs.watch` 한다. Rust `watch.rs` 는 `notify` 로 그 폴더들만(하위 폴더 전체는 아님) 지켜보다가, 바뀜이 0.3초 멈추면 바뀐 폴더들을 `fs-changed` 이벤트로 한 번에 보낸다. 이 앱의 복사·이동 중(`busyRef`)에는 무시한다 — 끝나면 어차피 새로 고친다.
- **창 나누기** (V-11, `core/workspace.ts`, `app/LayoutButtons.tsx`, `app/Splitters.tsx`): 작업 공간은 늘 패널 4개(`Side` 0 왼쪽 위, 1 오른쪽 위, 2 왼쪽 아래, 3 오른쪽 아래)를 갖고, `layout`(`1`·`2h`·`2v`·`4`)이 보일 패널을 정한다(`shownSides`). 창 grid 는 왼쪽 목록 + 열 1~2개 × 줄 1~2개이고 패널은 `Side` 로 칸을 정한다. 짝 패널은 `pairOf`, Tab 차례는 `nextShown`. 저장 형식은 패널 4개와 `layout`(예전 2개·`rightShown` 도 읽는다). 탭 그룹도 패널 4개와 `layout` 을 저장한다.
- **탭 그룹 = 워크스페이스** (S-6, `core/tabGroups.ts`, `app/TabGroups.tsx`): 그룹(처음 3개, ＋ 로 최대 20개, S-7; 이름·양쪽 패널 탭과 활성 탭·오른쪽 패널 표시·접힘)를 `App` 이 갖고 localStorage(`advexp.tabGroups`)에 저장한다. 창이 있는 그룹은 `Workspace.group` 이고, `App` 의 effect 가 작업 공간이 바뀔 때마다 `snapshot` 을 그 그룹에 저장한다(바뀐 게 없으면 같은 값). 다른 그룹으로는 동작 `switchGroup` 으로 양쪽 패널을 되살린다. 옛 데이터: v0.1.7 그룹 목록과 v0.1.5~0.1.6 `advexp.stash`·`advexp.stash2` 는 왼쪽 패널 탭이 되고, 그룹이 저장되지 않은 작업 공간은 v0.1.7 패널 그룹 또는 비어 있는 첫 그룹에서 시작한다. 탭을 그룹·즐겨찾기 구역(`data-drop-place`, 지금 그룹은 표시 안 함)에 놓는 것과 그룹 폴더를 탭 줄에 놓는 것은 `dragging.ts` 가 처리하고 `TabGroups` 가 받는다. 그룹을 지우면 동작 `groupRemoved` 가 `Workspace.group` 번호를 맞춘다.
- **즐겨찾기·메모** (S-2, F-10): `App` 이 갖고 localStorage 에 저장한다. 메모는 소문자 경로 → 글. 이름 바꾸기·이동·복사·실행 취소 뒤 `pathMoved(from, to, copy)` 가 메모(폴더면 안쪽까지)와 즐겨찾기(이동만)를 새 경로로 옮긴다.
- **실행 취소** (F-9, `core/undo.ts`): `App` 의 단계 목록(최대 50). 이름 바꾸기는 원래 이름으로, 이동은 원래 폴더로 되돌려 옮기고(겹쳐 " (2)" 가 붙으면 원래 이름으로), 복사·압축·압축 풀기는 묻고 만든 것을 휴지통으로 보낸다 (영구 삭제 없음).
- **021 설정 가져오기** (U-4): 처음 실행 때 한 번(`advexp.imported021`), Rust `read_021_settings` 가 `~\.Advance_Explorer` 의 `favorites.json`·`tabs.json`·`file_memos.json` 을 글 그대로 읽어 오고, `core/import021.ts` 가 021 형식을 풀어 합친다. 021 파일은 바꾸지 않는다.
- **폴더 펼치기** (`FileList`, F-20): 펼친 폴더의 내용을 `listing.open`(소문자 경로 → 항목)에 두고, 화면에는 `rows`(항목 + 깊이)로 펴서 보여 준다. 새로 고침 때 펼친 폴더도 다시 읽고, 사라진 폴더는 접는다. 다른 폴더로 가면 모두 접힌다. 이름 필터는 펼친 폴더 안까지 찾는다 (`entries.buildRows`): 안쪽에 맞는 항목이 있으면 거쳐 가는 폴더는 남고, 이름이 맞는 폴더는 안쪽을 모두 보여 준다.
- **선택** (`FileList`): 선택·커서·범위 기준점을 인덱스가 아니라 경로로 기억한다. 정렬·필터가 바뀌어도 같은 항목에 남는다. 새 폴더·붙여넣기·이름 바꾸기 뒤에는 `pending` 에 넣어 둔 경로를 다음 읽기 때 선택한다.

## 3. 파일 작업 흐름

1. `FileList` 가 `fs.copy / move / rename / trash / createDir` 를 부른다 (`attempt` 로 감싸 오류는 창으로 보여 주고, 끝나면 `refresh`).
2. 데스크톱: `tauriFs` → `invoke` → `lib.rs` 명령 → `fs_ops.rs`. 느린 작업은 `spawn_blocking` 으로 다른 스레드에서 한다.
3. 겹치는 이름은 Windows 처럼 `이름 (2).확장자` 를 붙인다 (`fs_ops::free_target`, `entries.freeName`).
4. 이동은 `fs::rename`, 드라이브가 다르면 복사 뒤 원본 삭제. 폴더를 자기 안으로 넣는 것은 막는다.
5. 삭제는 `trash` 크레이트로 휴지통에 보낸다.
6. **폴더 링크:** 정션·심볼릭 링크는 Windows 탐색기처럼 따라 들어가 복사한다. 다만 `Walker` 는 들어가 있는 폴더들의 실제 경로(`canonicalize`)와 이번 복사가 만든 폴더들을 기억해, ① 들어가 있는 폴더나 그 위 폴더로 가는 링크(반복), ② 만든 폴더 안으로 가는 링크(복사본을 다시 복사하며 끝없이 커짐)는 건너뛴다. 이동 중 원본 지우기(`remove_dir_all`)는 링크 자체만 지운다.
7. **진행 창·취소 (F-19):** `copy_paths`/`move_paths` 명령은 Tauri `Channel` 로 진행(완료 파일 수, 전체 파일 수, 지금 파일)을 약 0.1초마다 보낸다. 복사는 먼저 파일 수를 센다(이동은 보통 즉시라 세지 않음, 전체 0). `cancel_transfer` 가 공유 플래그를 세우면 다음 파일 전에 멈추고 `취소했습니다.` 로 끝난다(화면은 오류로 보이지 않음). 이미 복사한 파일은 남고, 드라이브 간 이동은 다 복사한 항목만 원본을 지운다. 화면은 `App.runTransfer` 가 0.3초 넘게 걸릴 때만 `TransferDialog` 를 띄우고, 그동안 키 입력과 다른 복사·이동을 막는다.

## 3-0. 압축·폴더 크기·속성

- **아이콘** (V-10, `icons.rs`): Windows `SHGetFileInfo` 로 아이콘을 받아 PNG data URL 로 보낸다. 보통 파일은 확장자별로, 폴더는 하나로 한 번만 받고(`SHGFI_USEFILEATTRIBUTES`, 디스크를 읽지 않음), exe·바로 가기·아이콘 파일, 읽기 전용·시스템 속성이 있는 폴더(desktop.ini 로 아이콘을 바꾼 특수 폴더), 드라이브만 경로마다 받는다. Rust 가 앱이 켜 있는 동안 기억한다. 화면은 `core/icons.ts` 가 한 번 그릴 때 필요한 것을 모아 한 번에 묻고, `FileIcon` 이 받은 아이콘을 그린다. 화면 배율이 1.5배 이상이면 32px 아이콘을 받아 16px 로 그린다. 데모 디스크는 아이콘이 없어 직접 그린 폴더·파일 모양을 쓴다.
- **연결 프로그램** (F-23, `open_with.rs`): Windows `SHOpenWithDialog` 를 앱 창(hwnd)을 주인으로 띄운다. 창이 닫힐 때까지 기다리므로 `spawn_blocking` 스레드에서 COM(STA)을 켜고 부른다. 취소는 오류가 아니다. 데모 디스크는 안내 문구만 보인다.
- **ZIP** (F-11, `archive.rs`): 압축은 `Walker` 와 같은 링크 반복 규칙으로 훑으며(`fs_ops::walk`) deflate 로 담는다. 만드는 ZIP 이 담는 폴더 안에 있으면 자기 자신은 뺀다. 취소·실패하면 만들던 ZIP 을 지운다(사용자 파일이 아니라 이 명령이 쓰던 파일). 풀기는 `enclosed_name` 으로 `..\` 같은 바깥 경로를 건너뛰고, 맨 위 이름이 겹치면 한 번만 " (2)" 를 붙여 안쪽이 함께 따라가게 한다. 덮어쓰지 않는다. 진행 창·취소는 복사와 같은 `Channel`·`CancelFlag`.
- **폴더 크기** (F-12): `fs_ops::folder_size` 가 파일 수·폴더 수·바이트·읽지 못한 수를 센다. 취소 플래그는 복사와 따로(`SizeCancel`) 둬서 복사 중에도 계산·중지할 수 있다. 화면은 `FileList` 의 `sizes`(경로 → 결과)에 두고, 다른 폴더로 가면 비운다.
- **속성** (F-18): `fs_ops::properties` 가 크기·세 날짜·특성(읽기 전용·숨김·시스템)을 주고, 폴더면 `PropertiesDialog` 가 `folderSize` 로 안쪽을 센다.

## 3-1. 탭과 사라진 폴더

- 폴더 이름을 바꾸거나 옮기면 `renamePath` 가 모든 탭의 방문 기록에서 그 폴더(와 안쪽 폴더) 경로를 새 경로로 바꾼다.
- 폴더를 읽지 못했을 때 `fs.isDir` 로 없어진 것인지 확인한다. 없어졌으면 가장 가까운 상위 폴더로 `replaceCurrent`(기록 단계를 늘리지 않음)하고 상태 줄에 알린다. 있는데 못 읽으면(권한) 오류를 보여 준다.
- 숨김: Windows 숨김·시스템 속성만 본다. 점으로 시작하는 이름은 숨기지 않는다.

## 4. 끌어다 놓기

- `tauri.conf.json` 의 `dragDropEnabled: true`: Windows 탐색기에서 끌어 온 파일을 Tauri 가 받아 `onDragDropEvent`(경로, 물리 픽셀 위치)로 알려 준다. 이걸 켜면 WebView2 의 HTML 끌어다 놓기가 동작하지 않으므로, 창 안의 끌기는 `app/dragging.ts` 가 마우스 이벤트로 한다.
- `dragging.ts`: 누른 뒤 5px 넘게 움직이면 끌기 시작. 놓을 곳은 페이지에 표시해 둔다: `.file-list[data-side]` 안의 `data-drop-folder="<경로>"`(폴더 행, 목록 빈 곳), `.tab-bar[data-side]` 안의 `data-drop-tab="<위치>"`. 마우스 아래 요소를 `elementFromPoint` 로 찾고, 놓으면 그 패널의 `FileList`(`onFilesDropped`)나 탭 줄(`onTabDropped`)에 넘긴다. Esc 로 취소, 끌던 표시는 `DragGhost`.
- 파일: 폴더 행 위에 놓으면 그 폴더로, 목록 빈 곳에 놓으면 그 패널의 폴더로. 기본은 이동, Ctrl 을 누르면 복사.
- 탭: 탭 위에 놓으면 그 자리, 탭 줄 빈 곳이면 끝.
- **창 밖으로 (F-17):** 파일을 끄는 중에 마우스가 창 밖으로 나가면 Rust `start_drag`(`drag` 크레이트, Windows `DoDragDrop`)에 넘긴다. Windows 탐색기·바탕 화면·다른 프로그램이 받으며, 늘 **복사**다 (`drag` 크레이트는 효과를 하나만 줄 수 있어 원본이 사라지지 않는 복사를 골랐다).
- **창 안으로 (F-17):** 다른 프로그램에서 끌어 온 파일은 놓은 폴더로 **복사**한다 (원본은 그대로). 원래 그 폴더에 있던 것이면 무시한다.

## 5. 목록 그리기

`@tanstack/react-virtual` 로 보이는 행만 그린다(행 높이 24px). 수만 개 항목 폴더에서도 DOM 이 수십 줄로 유지된다.

## 6. 화면 확대·축소, 오류 대비

- 확대·축소(V-5)는 802 `core/zoom.ts` 를 그대로 쓴다. 데스크톱은 WebView 자체 배율(`setZoom`), 브라우저 데모는 CSS `zoom`. 배율은 설정에 저장한다.
- `ViewErrorBoundary`(802 와 같음)가 왼쪽 목록과 각 패널을 감싸, 한 부분이 그리다 오류 나도 창 전체가 비지 않는다.

## 7. 자동 업데이트

- `app/updater.ts`: 시작 3초 뒤 `check()` → 새 버전이면 묻고 `downloadAndInstall()`. 설치 파일(NSIS, `passive`)이 앱을 닫고 바꾼 뒤 다시 켠다.
- 포터블 exe 는 옆에 `uninstall.exe` 가 없어서 `is_portable` 이 참 → 업데이트하지 않는다.
- 서명: 공개 키는 `tauri.conf.json`, 개인 키는 레포 Secrets. 서명이 맞지 않는 파일은 설치하지 않는다.
