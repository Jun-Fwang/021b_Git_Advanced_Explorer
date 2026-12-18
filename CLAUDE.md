# 세션 규칙 (021b_Git_Advanced_Explorer)

이 레포에서 작업하는 모든 세션은 아래 규칙을 따른다. 사용자와는 한국어로 대화한다.

이 레포는 `021_Git_Advanced_Explorer`(Python + PySide6)를 `802_Git_MarkDownMap` 과 같은 구성(Tauri 2 + React)으로 새로 만드는 레포다. 규칙은 802 규칙을 바탕으로 021 규칙을 더했다 (2026-12-16).

## 0. 먼저 읽기

- **공개 레포다.** 커밋·이슈·릴리스는 누구나 본다. 키·개인 경로·개인 정보를 커밋하지 않는다. 커밋 작성자 이메일은 GitHub noreply 주소(`82016636+Jun-Fwang@users.noreply.github.com`)를 쓴다.
- **자동 업데이트 서명:** 개인 키(`%USERPROFILE%\.tauri\advance-explorer.key`, 레포 Secrets `TAURI_SIGNING_PRIVATE_KEY`)는 출력·복사·커밋하지 않는다. `src-tauri/tauri.conf.json` 의 `plugins.updater.pubkey`·`endpoints` 는 사용자가 요청할 때만 바꾼다 (바뀌면 이미 설치된 앱이 업데이트를 못 받는다).
- **릴리스 태그(`v*`) push 는 하기 전에 사용자에게 묻는다.** 태그를 push 하면 공개 릴리스가 나가고, 설치된 앱이 그 버전을 받아 설치한다 (5장).
- **작업 폴더:** 설정·임시 파일은 이 레포 안에만 둔다. 부모 폴더 `D:\Github_Mini` 에 파일을 만들지 않는다 (예외: 미리보기용 `D:\Github_Mini\.claude\launch.json` 의 `advance-explorer-web` 항목).
- **실제 파일로 시험하지 않는다.** 복사·이동·삭제·이름 바꾸기는 `pnpm dev`(메모리 데모 디스크), Rust 테스트(임시 폴더), 또는 직접 만든 임시 폴더에서만 시험한다. 삭제는 늘 휴지통으로 보낸다 (영구 삭제 기능을 만들지 않는다).
- 되돌리기 어려운 일(태그·릴리스, 강제 push, 기록 재작성, 파일 삭제)은 하기 전에 사용자에게 묻는다.

## 1. 작업 흐름

혼자 쓰는 레포라 PR 없이 `main` 에 바로 push 한다.

1. **Plan**: 처음 변경·검토 요청을 받으면 먼저 plan을 짠다.
2. **착수보고**: 코드를 바꾸기 전에 보고한다.
   - 무엇을, 왜, 어느 파일을 바꾸는지 짧게 적는다.
   - 승인을 기다리지 않고 바로 진행한다 (0장의 되돌리기 어려운 일은 예외).
3. **push 전 확인**: PR 이 없으므로 로컬에서 아래가 통과해야 push 한다.
   - `pnpm lint` (ESLint + 타입 검사), `pnpm test` (Vitest), `pnpm build`
   - 화면·동작을 바꿨으면 `pnpm e2e` (Playwright) 도 돌린다. Rust(`src-tauri/`) 를 바꿨으면 `cargo test --manifest-path src-tauri/Cargo.toml` 과 `pnpm tauri build` 또는 `cargo check` 로 확인한다.
4. **완료보고**: 코드 변경이 끝나면 보고한다.
   - 바뀐 파일
   - 변경 내용 요약
   - 확인한 것과 확인 못 한 것 (돌린 명령과 결과)
5. **커밋·푸시**: 완료보고 후 커밋하고 `origin/main` 까지 push 한다.
   - 커밋 메시지 형식: `YYYY-MMDD-HHMM 변경 요약` (로컬 시각)
   - 예: `2026-1216-1530 1단계: 두 패널·탭·기본 파일 작업, 자동 업데이트`
   - push 뒤 GitHub Actions `CI` 결과를 확인한다. 실패하면 다음 작업보다 먼저 고친다.
   - 며칠 걸리거나 실험적인 작업은 사용자가 원할 때만 브랜치(`feat/…`, `fix/…`)에서 한다.

## 2. 파일 번호 체계

- **코드 파일에는 C번호를 붙이지 않는다.** 코드는 모두 `src/`, `src-tauri/` 폴더 안에 있고, 폴더 안 파일과 도구가 이름을 정하는 파일(`package.json`, `vite.config.ts`, `Cargo.toml`, `main.rs`, `lib.rs` 등)은 번호를 붙이지 않는다.
- `AdvanceExplorer_Install.bat`, `AdvanceExplorer_Run.bat` 은 README 와 사용자가 이 이름으로 실행하므로 이름을 바꾸지 않는다.
- 문서는 200번대, 환경 설정은 300번대. 새 문서는 `M208_…` 부터.

| 파일 | 내용 |
| :-- | :-- |
| `M201_Architecture.md` | 전체 구조 |
| `M202_Architecture_Summary.md` | 구조 요약 |
| `M203_CHANGELOG.md` | 변경 이력 (날짜별, 최신이 위) |
| `M204_Plan.md` | 구현 계획 (단계별 로드맵, 021 기능 이식 표) |
| `M205_PRD.md` | 요구사항. 기능 ID(`F-1`, `T-2`, `U-1` 등)가 여기 있다 |
| `M206_Update_Plan.md` | 사용자 업데이트 요청 목록 |
| `M207_Feature_Checklist.md` | 021 전체 기능 체크리스트 (코드 기준, 021b 상태) |
| `S301_Environment_Setup.md` | 개발 환경 설치, 빌드·릴리스 방법 |
| `README.md` | 사용자용 실행·설치 안내 |

- **필수 파일 예외:** `S302_requirements.txt` 는 만들지 않는다. 의존 패키지는 `package.json`·`pnpm-lock.yaml`(프론트엔드)과 `src-tauri/Cargo.toml`·`Cargo.lock`(Rust)이 관리한다.
- 설계 검토·측정 기록은 `docs/` 에 번호 없이 둔다.

## 3. 문서 관리

- 코드를 바꿀 때마다 `M203_CHANGELOG.md` 맨 위에 `## [YYYY-MM-DD] 제목` 과 `Added`·`Changed`·`Fixed` 로 기록한다.
- 구조가 바뀌면 `M201_Architecture.md`와 `M202_Architecture_Summary.md`도 함께 갱신한다.
- 새 기능은 `M205_PRD.md` 에 기능 ID 를 붙이고, 커밋 메시지·CHANGELOG 에 그 ID 를 적는다. 021 에서 가져온 기능은 `M204_Plan.md` 이식 표의 상태도 고친다.
- `M206_Update_Plan.md` 요청을 끝내면 그 항목 앞에 `✅ (완료, PRD …)` 를 붙인다. 요청 원문은 지우지 않는다.
- 사용법·설치 방법이 바뀌면 `README.md` 와 `S301_Environment_Setup.md` 도 고친다.

## 4. 코드 스타일

- TypeScript + React, Prettier(`.prettierrc.json`) 와 ESLint(`eslint.config.js`) 설정을 따른다. 줄마다 주석을 달지 않는다.
- 코드 주석은 영어로 쓴다 (함수 위 `/** … */` 설명, 필요한 곳만 `//`). 코드만 보고 알기 어려운 이유·제약을 적는다. 문서(`M2xx`, `README.md`)와 화면 문구는 한국어.
- 화면이 없는 로직은 `src/core/` 에 두고 같은 폴더의 `*.test.ts` 에 테스트를 추가하거나 고친다. 화면 동작은 `e2e/*.spec.ts`, 디스크 작업은 `src-tauri/src/fs_ops.rs` 의 테스트.
- 디스크를 바꾸는 기능은 `src/core/fs/types.ts` 의 `FileSystem` 에 넣고 `tauriFs`(Rust 명령)와 `memoryFs`(데모 디스크) 둘 다 구현한다. 그래야 브라우저 데모와 e2e 에서도 동작한다.

## 5. 릴리스 (사용자가 요청할 때만)

1. 버전을 세 곳에서 같이 올린다: `package.json`, `src-tauri/Cargo.toml`, `src-tauri/tauri.conf.json`.
2. `M203_CHANGELOG.md` 에 `## [YYYY-MM-DD] v<버전> 릴리스` 를 적고, 커밋·push 한 뒤 CI 통과를 확인한다.
3. **사용자에게 확인을 받고** `git tag v<버전>` → `git push origin v<버전>`.
4. Actions `Release` 가 끝나면 릴리스에 설치 파일(`-setup.exe`), 서명(`.sig`), `latest.json`, 포터블 exe(`_portable.exe`)가 모두 올라왔는지 확인해 보고한다.
