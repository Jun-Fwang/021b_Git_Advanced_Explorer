//! File operations behind the explorer panels (PRD F-1..F-8). Everything here works on
//! plain paths: the app is a file explorer, so it may read and change any folder the
//! Windows user can, exactly like Windows Explorer does.

use serde::Serialize;
use std::fs;
use std::io;
use std::path::{Path, PathBuf};
use std::time::UNIX_EPOCH;

#[derive(Debug, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Entry {
    pub name: String,
    pub path: String,
    pub is_dir: bool,
    pub size: u64,
    /// Milliseconds since 1970, or None when Windows does not report it.
    pub modified: Option<f64>,
    pub hidden: bool,
}

pub(crate) fn path_string(p: &Path) -> String {
    p.to_string_lossy().into_owned()
}

#[cfg(windows)]
fn is_hidden(meta: &fs::Metadata) -> bool {
    use std::os::windows::fs::MetadataExt;
    const HIDDEN: u32 = 0x2;
    const SYSTEM: u32 = 0x4;
    meta.file_attributes() & (HIDDEN | SYSTEM) != 0
}

#[cfg(not(windows))]
fn is_hidden(_meta: &fs::Metadata) -> bool {
    false
}

/// What the properties window shows (PRD F-18). Times are milliseconds since 1970.
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Properties {
    pub name: String,
    pub path: String,
    pub is_dir: bool,
    /// The file's size; 0 for a folder (its total comes from `folder_size`).
    pub size: u64,
    pub created: Option<f64>,
    pub modified: Option<f64>,
    pub accessed: Option<f64>,
    pub hidden: bool,
    pub readonly: bool,
    pub system: bool,
}

fn millis(t: io::Result<std::time::SystemTime>) -> Option<f64> {
    t.ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_millis() as f64)
}

pub fn properties(path: &Path) -> Result<Properties, String> {
    let meta = fs::metadata(path).map_err(|e| format!("{}: {e}", path_string(path)))?;
    #[cfg(windows)]
    let (hidden, system) = {
        use std::os::windows::fs::MetadataExt;
        let a = meta.file_attributes();
        (a & 0x2 != 0, a & 0x4 != 0)
    };
    #[cfg(not(windows))]
    let (hidden, system) = (false, false);
    Ok(Properties {
        name: path
            .file_name()
            .map(|n| n.to_string_lossy().into_owned())
            .unwrap_or_else(|| path_string(path)),
        path: path_string(path),
        is_dir: meta.is_dir(),
        size: if meta.is_dir() { 0 } else { meta.len() },
        created: millis(meta.created()),
        modified: millis(meta.modified()),
        accessed: millis(meta.accessed()),
        hidden,
        readonly: meta.permissions().readonly(),
        system,
    })
}

/// The settings files 021 left in `~\.Advance_Explorer`, read as they are (PRD U-4).
/// Only read, never changed, so 021 keeps working.
#[derive(Debug, Default, Serialize)]
pub struct Legacy021Files {
    pub favorites: Option<String>,
    pub tabs: Option<String>,
    pub memos: Option<String>,
}

/// A settings file bigger than this is not 021's.
const LEGACY_MAX: u64 = 32 * 1024 * 1024;

pub fn read_021_settings(home: &Path) -> Legacy021Files {
    let dir = home.join(".Advance_Explorer");
    let read = |name: &str| {
        let p = dir.join(name);
        let small = fs::metadata(&p).is_ok_and(|m| m.is_file() && m.len() <= LEGACY_MAX);
        if small {
            fs::read_to_string(p).ok()
        } else {
            None
        }
    };
    Legacy021Files {
        favorites: read("favorites.json"),
        tabs: read("tabs.json"),
        memos: read("file_memos.json"),
    }
}

/// The folder's entries. Entries that cannot be read (removed meanwhile, no access) are left out.
pub fn list_dir(path: &Path) -> io::Result<Vec<Entry>> {
    let mut out = Vec::new();
    for item in fs::read_dir(path)? {
        let Ok(item) = item else { continue };
        let Ok(meta) = item.metadata() else { continue };
        let name = item.file_name().to_string_lossy().into_owned();
        // Only the Windows attributes count, as in Windows Explorer: `.git` is not hidden.
        let hidden = is_hidden(&meta);
        // A link to a folder (junction, symlink) is shown and opened as a folder.
        let is_dir = meta.is_dir() || (meta.is_symlink() && item.path().is_dir());
        out.push(Entry {
            path: path_string(&item.path()),
            name,
            is_dir,
            size: if is_dir { 0 } else { meta.len() },
            modified: meta
                .modified()
                .ok()
                .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
                .map(|d| d.as_millis() as f64),
            hidden,
        });
    }
    Ok(out)
}

#[derive(Debug, Serialize)]
pub struct Drive {
    pub path: String,
    /// The volume name, or a name for the kind of drive when it has none.
    pub label: String,
    /// "fixed", "removable", "network" or "cdrom".
    pub kind: &'static str,
}

#[cfg(windows)]
pub fn drives() -> Vec<Drive> {
    unsafe extern "system" {
        fn GetLogicalDrives() -> u32;
        fn GetDriveTypeW(root: *const u16) -> u32;
        fn SetErrorMode(mode: u32) -> u32;
        fn GetVolumeInformationW(
            root: *const u16,
            name: *mut u16,
            name_len: u32,
            serial: *mut u32,
            max_component: *mut u32,
            flags: *mut u32,
            fs_name: *mut u16,
            fs_name_len: u32,
        ) -> i32;
    }
    const SEM_FAILCRITICALERRORS: u32 = 0x1;
    // SAFETY: plain Win32 calls; every pointer is to a live, NUL-terminated or sized buffer.
    unsafe {
        // An empty card reader or DVD drive must not pop up "insert a disk" dialogs.
        SetErrorMode(SEM_FAILCRITICALERRORS);
        let mask = GetLogicalDrives();
        (0..26u8)
            .filter(|i| mask & (1 << i) != 0)
            .map(|i| {
                let path = format!("{}:\\", (b'A' + i) as char);
                let root: Vec<u16> = path.encode_utf16().chain([0]).collect();
                let kind = match GetDriveTypeW(root.as_ptr()) {
                    2 => "removable",
                    4 => "network",
                    5 => "cdrom",
                    _ => "fixed",
                };
                // A disconnected network drive can take seconds to answer: use its kind only.
                let mut name = [0u16; 261];
                let named = kind != "network"
                    && GetVolumeInformationW(
                        root.as_ptr(),
                        name.as_mut_ptr(),
                        name.len() as u32,
                        std::ptr::null_mut(),
                        std::ptr::null_mut(),
                        std::ptr::null_mut(),
                        std::ptr::null_mut(),
                        0,
                    ) != 0;
                let volume = if named {
                    let end = name.iter().position(|&c| c == 0).unwrap_or(name.len());
                    String::from_utf16_lossy(&name[..end])
                } else {
                    String::new()
                };
                let label = if volume.trim().is_empty() {
                    match kind {
                        "removable" => "USB 드라이브",
                        "network" => "네트워크 드라이브",
                        "cdrom" => "CD 드라이브",
                        _ => "로컬 디스크",
                    }
                    .to_string()
                } else {
                    volume
                };
                Drive { path, label, kind }
            })
            .collect()
    }
}

#[cfg(not(windows))]
pub fn drives() -> Vec<Drive> {
    vec![Drive {
        path: "/".into(),
        label: "/".into(),
        kind: "fixed",
    }]
}

pub fn home_dir() -> String {
    std::env::var("USERPROFILE")
        .or_else(|_| std::env::var("HOME"))
        .unwrap_or_else(|_| "C:\\".into())
}

/// A name for a new or renamed item: one path part, not empty, no characters Windows refuses.
pub fn check_name(name: &str) -> Result<(), String> {
    let trimmed = name.trim();
    if trimmed.is_empty() || trimmed == "." || trimmed == ".." {
        return Err("이름을 입력하세요.".into());
    }
    if let Some(c) = name
        .chars()
        .find(|c| r#"\/:*?"<>|"#.contains(*c) || c.is_control())
    {
        return Err(format!("이름에 쓸 수 없는 문자입니다: {c}"));
    }
    if name.ends_with('.') || name.ends_with(' ') {
        return Err("이름은 마침표나 공백으로 끝날 수 없습니다.".into());
    }
    Ok(())
}

/// Splits "report.final.txt" into ("report.final", ".txt"); folders and dot-files keep the whole name.
fn split_ext(name: &str, is_dir: bool) -> (&str, &str) {
    if is_dir {
        return (name, "");
    }
    match name.rfind('.') {
        Some(i) if i > 0 => (&name[..i], &name[i..]),
        _ => (name, ""),
    }
}

/// `dir\name`, or `dir\name (2)`, `dir\name (3)`… when that name is taken (like Windows Explorer).
pub fn free_target(dir: &Path, name: &str, is_dir: bool) -> PathBuf {
    let first = dir.join(name);
    if !first.exists() {
        return first;
    }
    let (stem, ext) = split_ext(name, is_dir);
    (2..)
        .map(|n| dir.join(format!("{stem} ({n}){ext}")))
        .find(|p| !p.exists())
        .expect("some numbered name is free")
}

pub fn create_dir(parent: &Path, name: &str) -> Result<String, String> {
    check_name(name)?;
    let target = parent.join(name.trim());
    if target.exists() {
        return Err(format!("같은 이름이 이미 있습니다: {}", name.trim()));
    }
    fs::create_dir(&target).map_err(|e| e.to_string())?;
    Ok(path_string(&target))
}

pub fn rename(path: &Path, new_name: &str) -> Result<String, String> {
    check_name(new_name)?;
    let parent = path.parent().ok_or("드라이브는 이름을 바꿀 수 없습니다.")?;
    let target = parent.join(new_name);
    let old_name = path
        .file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .unwrap_or_default();
    // Changing only the letter case is a rename of the same item, not a clash.
    if target.exists() && !old_name.eq_ignore_ascii_case(new_name) {
        return Err(format!("같은 이름이 이미 있습니다: {new_name}"));
    }
    fs::rename(path, &target).map_err(|e| e.to_string())?;
    Ok(path_string(&target))
}

/// True when `inner` is `outer` or lies inside it (a folder cannot go into itself).
fn is_within(inner: &Path, outer: &Path) -> bool {
    let norm = |p: &Path| path_string(p).trim_end_matches(['\\', '/']).to_lowercase();
    let (i, o) = (norm(inner), norm(outer));
    i == o || i.starts_with(&format!("{o}\\")) || i.starts_with(&format!("{o}/"))
}

/// Progress of a copy or move (PRD F-19): asked before each file whether to go on, told after it.
pub trait Progress {
    fn cancelled(&self) -> bool;
    fn file_done(&mut self, path: &Path);
}

/// No reporting and no cancel.
pub struct Silent;

impl Progress for Silent {
    fn cancelled(&self) -> bool {
        false
    }
    fn file_done(&mut self, _path: &Path) {}
}

/// The error text of a cancelled copy or move; the screen shows no error for it.
pub const CANCELLED: &str = "취소했습니다.";

fn cancelled() -> io::Error {
    io::Error::new(io::ErrorKind::Interrupted, CANCELLED)
}

/// Walks folders like Windows Explorer: links to folders (junctions, symlinks) are followed,
/// but a link back into a folder already being walked is skipped. Without that, a loop such
/// as `AppData\Local\Application Data` (a junction to its own parent) would copy forever.
struct Walker<'a> {
    progress: &'a mut dyn Progress,
    /// Real paths of the folders being walked, outermost first.
    open: Vec<PathBuf>,
    /// Real paths of the folders this copy made: a link into them would copy the copy as it grows.
    made: Vec<PathBuf>,
}

impl<'a> Walker<'a> {
    fn new(progress: &'a mut dyn Progress) -> Self {
        Walker {
            progress,
            open: Vec::new(),
            made: Vec::new(),
        }
    }

    /// Enters `dir` unless a folder link makes it a loop: `dir` is a folder being walked or one
    /// above it, or lies inside what this copy made. Returns false to skip it.
    fn enter(&mut self, dir: &Path) -> io::Result<bool> {
        let real = fs::canonicalize(dir)?;
        if self.open.iter().any(|o| o.starts_with(&real))
            || self.made.iter().any(|m| real.starts_with(m))
        {
            return Ok(false);
        }
        self.open.push(real);
        Ok(true)
    }

    fn copy(&mut self, src: &Path, dst: &Path) -> io::Result<()> {
        if !src.is_dir() {
            if self.progress.cancelled() {
                return Err(cancelled());
            }
            fs::copy(src, dst)?;
            self.progress.file_done(src);
            return Ok(());
        }
        if !self.enter(src)? {
            return Ok(());
        }
        let result = fs::create_dir(dst).and_then(|()| {
            self.made.push(fs::canonicalize(dst)?);
            for item in fs::read_dir(src)? {
                let item = item?;
                self.copy(&item.path(), &dst.join(item.file_name()))?;
            }
            Ok(())
        });
        self.open.pop();
        result
    }

    fn count(&mut self, src: &Path) -> u64 {
        if !src.is_dir() {
            return 1;
        }
        if !self.enter(src).unwrap_or(false) {
            return 0;
        }
        let n = fs::read_dir(src)
            .map(|items| items.flatten().map(|item| self.count(&item.path())).sum())
            .unwrap_or(0);
        self.open.pop();
        n
    }
}

impl Walker<'_> {
    /// Adds up `src`: files and their bytes; folders that cannot be read are counted, not fatal.
    fn size(&mut self, src: &Path, total: &mut FolderSize) -> io::Result<()> {
        if self.progress.cancelled() {
            return Err(cancelled());
        }
        let meta = match fs::metadata(src) {
            Ok(m) => m,
            Err(_) => {
                total.errors += 1;
                return Ok(());
            }
        };
        if !meta.is_dir() {
            total.files += 1;
            total.bytes += meta.len();
            return Ok(());
        }
        match self.enter(src) {
            Ok(true) => {}
            Ok(false) => return Ok(()),
            Err(_) => {
                total.errors += 1;
                return Ok(());
            }
        }
        total.folders += 1;
        let result = match fs::read_dir(src) {
            Ok(items) => items
                .flatten()
                .try_for_each(|item| self.size(&item.path(), total)),
            Err(_) => {
                total.errors += 1;
                Ok(())
            }
        };
        self.open.pop();
        result
    }

    /// Calls `f(path, name inside the archive, is_dir)` for `src` and all it holds,
    /// with the same link-loop rule as a copy. `rel` uses `/`, as zip names do.
    fn visit(
        &mut self,
        src: &Path,
        rel: &str,
        f: &mut dyn FnMut(&Path, &str, bool) -> io::Result<()>,
    ) -> io::Result<()> {
        if !src.is_dir() {
            if self.progress.cancelled() {
                return Err(cancelled());
            }
            f(src, rel, false)?;
            self.progress.file_done(src);
            return Ok(());
        }
        if !self.enter(src)? {
            return Ok(());
        }
        let result = f(src, rel, true).and_then(|()| {
            let mut items: Vec<_> = fs::read_dir(src)?.collect::<io::Result<_>>()?;
            items.sort_by_key(|i| i.file_name());
            for item in items {
                let name = item.file_name().to_string_lossy().into_owned();
                self.visit(&item.path(), &format!("{rel}/{name}"), f)?;
            }
            Ok(())
        });
        self.open.pop();
        result
    }
}

/// What a folder holds, for the size column (PRD F-12).
#[derive(Debug, Default, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct FolderSize {
    pub bytes: u64,
    pub files: u64,
    /// Folders inside, the folder itself included.
    pub folders: u64,
    /// Items that could not be read (no access, gone meanwhile).
    pub errors: u64,
}

/// Adds up a folder (PRD F-12); stops with `CANCELLED` when the progress says so.
pub fn folder_size(path: &Path, progress: &mut dyn Progress) -> Result<FolderSize, String> {
    if !path.is_dir() {
        return Err(format!("폴더가 아닙니다: {}", path_string(path)));
    }
    let mut total = FolderSize::default();
    Walker::new(progress)
        .size(path, &mut total)
        .map_err(|e| describe(&path_string(path), e))?;
    Ok(total)
}

/// Walks `sources` for an archive: each source by its own name at the top.
pub(crate) fn walk(
    sources: &[PathBuf],
    progress: &mut dyn Progress,
    f: &mut dyn FnMut(&Path, &str, bool) -> io::Result<()>,
) -> Result<(), String> {
    let mut walker = Walker::new(progress);
    for src in sources {
        let name = item_name(src)?;
        walker
            .visit(src, &name, f)
            .map_err(|e| describe(&name, e))?;
    }
    Ok(())
}

/// How many files a copy of `sources` goes through (for the progress bar).
pub fn count_files(sources: &[PathBuf]) -> u64 {
    let mut silent = Silent;
    let mut walker = Walker::new(&mut silent);
    sources.iter().map(|s| walker.count(s)).sum()
}

fn item_name(src: &Path) -> Result<String, String> {
    src.file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .ok_or_else(|| {
            format!(
                "드라이브 전체는 복사·이동할 수 없습니다: {}",
                path_string(src)
            )
        })
}

pub(crate) fn describe(name: &str, e: io::Error) -> String {
    if e.kind() == io::ErrorKind::Interrupted {
        CANCELLED.into()
    } else {
        format!("{name}: {e}")
    }
}

/// Copies each source into `dest`; a taken name gets a number. Returns the new paths.
pub fn copy_paths(
    sources: &[PathBuf],
    dest: &Path,
    progress: &mut dyn Progress,
) -> Result<Vec<String>, String> {
    let mut walker = Walker::new(progress);
    let mut out = Vec::new();
    for src in sources {
        let name = item_name(src)?;
        if src.is_dir() && is_within(dest, src) {
            return Err(format!("폴더를 자기 안으로 복사할 수 없습니다: {name}"));
        }
        let target = free_target(dest, &name, src.is_dir());
        walker.copy(src, &target).map_err(|e| describe(&name, e))?;
        out.push(path_string(&target));
    }
    Ok(out)
}

/// Moves each source into `dest` (copy + delete across drives). An item already in
/// `dest` stays where it is. Returns the new paths.
pub fn move_paths(
    sources: &[PathBuf],
    dest: &Path,
    progress: &mut dyn Progress,
) -> Result<Vec<String>, String> {
    let mut walker = Walker::new(progress);
    let mut out = Vec::new();
    for src in sources {
        let name = item_name(src)?;
        if src
            .parent()
            .is_some_and(|p| is_within(p, dest) && is_within(dest, p))
        {
            out.push(path_string(src));
            continue;
        }
        if src.is_dir() && is_within(dest, src) {
            return Err(format!("폴더를 자기 안으로 옮길 수 없습니다: {name}"));
        }
        if walker.progress.cancelled() {
            return Err(CANCELLED.into());
        }
        let target = free_target(dest, &name, src.is_dir());
        match fs::rename(src, &target) {
            Ok(()) => {}
            Err(e) if e.kind() == io::ErrorKind::CrossesDevices => {
                // A cancelled copy leaves the source as it was; only a finished copy removes it.
                walker.copy(src, &target).map_err(|e| describe(&name, e))?;
                // remove_dir_all removes links themselves, never what they point to.
                let removed = if src.is_dir() {
                    fs::remove_dir_all(src)
                } else {
                    fs::remove_file(src)
                };
                removed
                    .map_err(|e| format!("{name}: 복사는 했지만 원본을 지우지 못했습니다 ({e})"))?;
            }
            Err(e) => return Err(format!("{name}: {e}")),
        }
        out.push(path_string(&target));
    }
    Ok(out)
}

pub fn is_dir(path: &Path) -> bool {
    path.is_dir()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn touch(p: &Path) {
        fs::write(p, b"x").unwrap();
    }

    #[test]
    fn names_windows_refuses_are_rejected() {
        assert!(check_name("a.txt").is_ok());
        for bad in ["", "  ", "..", "a/b", "a\\b", "a:b", "a?", "end.", "end "] {
            assert!(check_name(bad).is_err(), "{bad:?}");
        }
    }

    #[test]
    fn taken_names_get_a_number_before_the_extension() {
        let dir = tempfile::tempdir().unwrap();
        touch(&dir.path().join("a.txt"));
        touch(&dir.path().join("a (2).txt"));
        fs::create_dir(dir.path().join("f.d")).unwrap();
        assert_eq!(
            free_target(dir.path(), "a.txt", false),
            dir.path().join("a (3).txt")
        );
        assert_eq!(
            free_target(dir.path(), "b.txt", false),
            dir.path().join("b.txt")
        );
        assert_eq!(
            free_target(dir.path(), "f.d", true),
            dir.path().join("f.d (2)")
        );
        touch(&dir.path().join(".env"));
        assert_eq!(
            free_target(dir.path(), ".env", false),
            dir.path().join(".env (2)")
        );
    }

    #[test]
    fn copy_keeps_the_source_and_numbers_a_clash() {
        let dir = tempfile::tempdir().unwrap();
        let src = dir.path().join("src");
        fs::create_dir_all(src.join("sub")).unwrap();
        touch(&src.join("sub").join("f.txt"));
        let out = copy_paths(&[src.clone()], dir.path(), &mut Silent).unwrap();
        assert_eq!(out, vec![path_string(&dir.path().join("src (2)"))]);
        assert!(
            dir.path()
                .join("src (2)")
                .join("sub")
                .join("f.txt")
                .exists()
        );
        assert!(src.join("sub").join("f.txt").exists());
    }

    #[test]
    fn a_folder_cannot_go_into_itself() {
        let dir = tempfile::tempdir().unwrap();
        let src = dir.path().join("src");
        fs::create_dir_all(src.join("inner")).unwrap();
        assert!(copy_paths(&[src.clone()], &src.join("inner"), &mut Silent).is_err());
        assert!(move_paths(&[src.clone()], &src, &mut Silent).is_err());
    }

    #[test]
    fn move_into_the_same_folder_changes_nothing() {
        let dir = tempfile::tempdir().unwrap();
        let f = dir.path().join("f.txt");
        touch(&f);
        assert_eq!(
            move_paths(&[f.clone()], dir.path(), &mut Silent).unwrap(),
            vec![path_string(&f)]
        );
        assert!(f.exists());
    }

    #[test]
    fn move_and_rename() {
        let dir = tempfile::tempdir().unwrap();
        let f = dir.path().join("f.txt");
        touch(&f);
        let to = dir.path().join("to");
        fs::create_dir(&to).unwrap();
        let moved = move_paths(&[f.clone()], &to, &mut Silent).unwrap();
        assert!(!f.exists());
        let renamed = rename(Path::new(&moved[0]), "g.txt").unwrap();
        assert!(Path::new(&renamed).ends_with("g.txt"));
        touch(&to.join("h.txt"));
        assert!(rename(Path::new(&renamed), "h.txt").is_err());
        assert!(rename(Path::new(&renamed), "G.txt").is_ok());
    }

    #[test]
    fn list_dir_reports_folders_and_sizes() {
        let dir = tempfile::tempdir().unwrap();
        fs::write(dir.path().join("a.txt"), b"hello").unwrap();
        fs::create_dir(dir.path().join("sub")).unwrap();
        let mut entries = list_dir(dir.path()).unwrap();
        entries.sort_by(|a, b| a.name.cmp(&b.name));
        assert_eq!(entries.len(), 2);
        assert_eq!(
            (entries[0].name.as_str(), entries[0].size, entries[0].is_dir),
            ("a.txt", 5, false)
        );
        assert!(entries[1].is_dir);
        assert!(entries[0].modified.is_some());
    }

    #[test]
    fn folder_size_adds_up_files_and_folders() {
        let tmp = tempfile::tempdir().unwrap();
        let root = tmp.path().join("크기");
        fs::create_dir_all(root.join("안").join("더 안")).unwrap();
        fs::write(root.join("a.bin"), vec![0u8; 1000]).unwrap();
        fs::write(root.join("안").join("b.bin"), vec![0u8; 24]).unwrap();
        let size = folder_size(&root, &mut Silent).unwrap();
        assert_eq!(
            size,
            FolderSize {
                bytes: 1024,
                files: 2,
                folders: 3,
                errors: 0
            }
        );
        assert!(folder_size(&root.join("a.bin"), &mut Silent).is_err());
    }

    #[test]
    fn properties_and_021_settings() {
        let tmp = tempfile::tempdir().unwrap();
        fs::write(tmp.path().join("a.txt"), "12345").unwrap();
        let p = properties(&tmp.path().join("a.txt")).unwrap();
        assert_eq!((p.name.as_str(), p.is_dir, p.size), ("a.txt", false, 5));
        assert!(p.modified.is_some());
        assert!(properties(&tmp.path().join("없음")).is_err());

        assert!(read_021_settings(tmp.path()).favorites.is_none());
        let dir = tmp.path().join(".Advance_Explorer");
        fs::create_dir(&dir).unwrap();
        fs::write(dir.join("favorites.json"), "{}").unwrap();
        fs::write(dir.join("file_memos.json"), "{\"a\": \"메모\"}").unwrap();
        let got = read_021_settings(tmp.path());
        assert_eq!(got.favorites.as_deref(), Some("{}"));
        assert!(got.tabs.is_none());
        assert!(got.memos.unwrap().contains("메모"));
    }

    #[test]
    fn create_dir_refuses_a_taken_name() {
        let dir = tempfile::tempdir().unwrap();
        assert!(create_dir(dir.path(), "new").is_ok());
        assert!(create_dir(dir.path(), "new").is_err());
    }

    #[test]
    fn dot_names_are_not_hidden() {
        let dir = tempfile::tempdir().unwrap();
        fs::create_dir(dir.path().join(".git")).unwrap();
        assert!(!list_dir(dir.path()).unwrap()[0].hidden);
    }

    /// Stops after `limit` files, like a user pressing 취소.
    struct StopAfter {
        limit: u64,
        done: u64,
    }

    impl Progress for StopAfter {
        fn cancelled(&self) -> bool {
            self.done >= self.limit
        }
        fn file_done(&mut self, _path: &Path) {
            self.done += 1;
        }
    }

    #[test]
    fn a_cancelled_copy_stops_and_says_so() {
        let dir = tempfile::tempdir().unwrap();
        let src = dir.path().join("src");
        fs::create_dir(&src).unwrap();
        for i in 0..5 {
            touch(&src.join(format!("{i}.txt")));
        }
        assert_eq!(count_files(&[src.clone()]), 5);
        let to = dir.path().join("to");
        fs::create_dir(&to).unwrap();
        let mut stop = StopAfter { limit: 2, done: 0 };
        assert_eq!(
            copy_paths(&[src.clone()], &to, &mut stop),
            Err(CANCELLED.to_string())
        );
        assert_eq!(stop.done, 2);
        let mut stop = StopAfter { limit: 0, done: 0 };
        assert_eq!(
            move_paths(&[src.clone()], &to, &mut stop),
            Err(CANCELLED.to_string())
        );
        assert!(src.exists());
    }

    /// A junction pointing back at its own parent folder must not be copied forever.
    #[cfg(windows)]
    #[test]
    fn a_folder_link_loop_is_copied_once() {
        let dir = tempfile::tempdir().unwrap();
        let src = dir.path().join("src");
        fs::create_dir(&src).unwrap();
        touch(&src.join("f.txt"));
        let made = std::process::Command::new("cmd")
            .args(["/C", "mklink", "/J"])
            .arg(src.join("loop"))
            .arg(&src)
            .output()
            .unwrap();
        assert!(made.status.success(), "mklink /J failed");
        assert!(
            list_dir(&src)
                .unwrap()
                .iter()
                .any(|e| e.name == "loop" && e.is_dir)
        );
        assert_eq!(count_files(&[src.clone()]), 1);
        let to = dir.path().join("to");
        fs::create_dir(&to).unwrap();
        copy_paths(&[src.clone()], &to, &mut Silent).unwrap();
        assert!(to.join("src").join("f.txt").exists());
        assert!(!to.join("src").join("loop").exists());
    }

    fn junction(link: &Path, target: &Path) {
        let made = std::process::Command::new("cmd")
            .args(["/C", "mklink", "/J"])
            .arg(link)
            .arg(target)
            .output()
            .unwrap();
        assert!(made.status.success(), "mklink /J failed");
    }

    /// A link to a folder above the copied one, which also holds the destination (found by using v0.1.0).
    #[cfg(windows)]
    #[test]
    fn a_link_to_a_parent_holding_the_destination_ends() {
        let dir = tempfile::tempdir().unwrap();
        let src = dir.path().join("src");
        let to = dir.path().join("to");
        fs::create_dir_all(src.join("deep")).unwrap();
        fs::create_dir(&to).unwrap();
        touch(&src.join("deep").join("f.txt"));
        junction(&src.join("deep").join("up"), dir.path());
        assert_eq!(count_files(&[src.clone()]), 1);
        copy_paths(&[src.clone()], &to, &mut Silent).unwrap();
        assert!(to.join("src").join("deep").join("f.txt").exists());
        assert!(!to.join("src").join("deep").join("up").exists());
    }

    /// A link to the destination folder: the copy must not copy itself as it grows.
    #[cfg(windows)]
    #[test]
    fn a_link_to_the_destination_does_not_copy_the_copy() {
        let dir = tempfile::tempdir().unwrap();
        let src = dir.path().join("src");
        let to = dir.path().join("to");
        fs::create_dir(&src).unwrap();
        fs::create_dir(&to).unwrap();
        touch(&src.join("f.txt"));
        touch(&to.join("old.txt"));
        junction(&src.join("there"), &to);
        copy_paths(&[src.clone()], &to, &mut Silent).unwrap();
        let there = to.join("src").join("there");
        assert!(
            there.join("old.txt").exists(),
            "the destination as it was is copied, like Windows Explorer"
        );
        assert!(!there.join("src").exists(), "but not the copy being made");
    }

    #[cfg(windows)]
    #[test]
    fn drives_have_names() {
        let drives = drives();
        let c = drives.iter().find(|d| d.path == "C:\\").expect("C: drive");
        assert_eq!(c.kind, "fixed");
        assert!(!c.label.trim().is_empty());
    }
}
