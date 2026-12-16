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

fn path_string(p: &Path) -> String {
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

/// The folder's entries. Entries that cannot be read (removed meanwhile, no access) are left out.
pub fn list_dir(path: &Path) -> io::Result<Vec<Entry>> {
    let mut out = Vec::new();
    for item in fs::read_dir(path)? {
        let Ok(item) = item else { continue };
        let Ok(meta) = item.metadata() else { continue };
        let name = item.file_name().to_string_lossy().into_owned();
        let hidden = is_hidden(&meta) || name.starts_with('.');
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

#[cfg(windows)]
pub fn drives() -> Vec<String> {
    unsafe extern "system" {
        fn GetLogicalDrives() -> u32;
    }
    // SAFETY: GetLogicalDrives takes no arguments and only returns a bit mask.
    let mask = unsafe { GetLogicalDrives() };
    (0..26u8)
        .filter(|i| mask & (1 << i) != 0)
        .map(|i| format!("{}:\\", (b'A' + i) as char))
        .collect()
}

#[cfg(not(windows))]
pub fn drives() -> Vec<String> {
    vec!["/".into()]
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
    if let Some(c) = name.chars().find(|c| r#"\/:*?"<>|"#.contains(*c) || c.is_control()) {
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
    let old_name = path.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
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

fn copy_recursive(src: &Path, dst: &Path) -> io::Result<()> {
    if src.is_dir() {
        fs::create_dir(dst)?;
        for item in fs::read_dir(src)? {
            let item = item?;
            copy_recursive(&item.path(), &dst.join(item.file_name()))?;
        }
        Ok(())
    } else {
        fs::copy(src, dst).map(|_| ())
    }
}

fn item_name(src: &Path) -> Result<String, String> {
    src.file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .ok_or_else(|| format!("드라이브 전체는 복사·이동할 수 없습니다: {}", path_string(src)))
}

/// Copies each source into `dest`; a taken name gets a number. Returns the new paths.
pub fn copy_paths(sources: &[PathBuf], dest: &Path) -> Result<Vec<String>, String> {
    let mut out = Vec::new();
    for src in sources {
        let name = item_name(src)?;
        if src.is_dir() && is_within(dest, src) {
            return Err(format!("폴더를 자기 안으로 복사할 수 없습니다: {name}"));
        }
        let target = free_target(dest, &name, src.is_dir());
        copy_recursive(src, &target).map_err(|e| format!("{name}: {e}"))?;
        out.push(path_string(&target));
    }
    Ok(out)
}

/// Moves each source into `dest` (copy + delete across drives). An item already in
/// `dest` stays where it is. Returns the new paths.
pub fn move_paths(sources: &[PathBuf], dest: &Path) -> Result<Vec<String>, String> {
    let mut out = Vec::new();
    for src in sources {
        let name = item_name(src)?;
        if src.parent().is_some_and(|p| is_within(p, dest) && is_within(dest, p)) {
            out.push(path_string(src));
            continue;
        }
        if src.is_dir() && is_within(dest, src) {
            return Err(format!("폴더를 자기 안으로 옮길 수 없습니다: {name}"));
        }
        let target = free_target(dest, &name, src.is_dir());
        match fs::rename(src, &target) {
            Ok(()) => {}
            Err(e) if e.kind() == io::ErrorKind::CrossesDevices => {
                copy_recursive(src, &target).map_err(|e| format!("{name}: {e}"))?;
                let removed = if src.is_dir() { fs::remove_dir_all(src) } else { fs::remove_file(src) };
                removed.map_err(|e| format!("{name}: 복사는 했지만 원본을 지우지 못했습니다 ({e})"))?;
            }
            Err(e) => return Err(format!("{name}: {e}")),
        }
        out.push(path_string(&target));
    }
    Ok(out)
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
        assert_eq!(free_target(dir.path(), "a.txt", false), dir.path().join("a (3).txt"));
        assert_eq!(free_target(dir.path(), "b.txt", false), dir.path().join("b.txt"));
        assert_eq!(free_target(dir.path(), "f.d", true), dir.path().join("f.d (2)"));
        touch(&dir.path().join(".env"));
        assert_eq!(free_target(dir.path(), ".env", false), dir.path().join(".env (2)"));
    }

    #[test]
    fn copy_keeps_the_source_and_numbers_a_clash() {
        let dir = tempfile::tempdir().unwrap();
        let src = dir.path().join("src");
        fs::create_dir_all(src.join("sub")).unwrap();
        touch(&src.join("sub").join("f.txt"));
        let out = copy_paths(&[src.clone()], dir.path()).unwrap();
        assert_eq!(out, vec![path_string(&dir.path().join("src (2)"))]);
        assert!(dir.path().join("src (2)").join("sub").join("f.txt").exists());
        assert!(src.join("sub").join("f.txt").exists());
    }

    #[test]
    fn a_folder_cannot_go_into_itself() {
        let dir = tempfile::tempdir().unwrap();
        let src = dir.path().join("src");
        fs::create_dir_all(src.join("inner")).unwrap();
        assert!(copy_paths(&[src.clone()], &src.join("inner")).is_err());
        assert!(move_paths(&[src.clone()], &src).is_err());
    }

    #[test]
    fn move_into_the_same_folder_changes_nothing() {
        let dir = tempfile::tempdir().unwrap();
        let f = dir.path().join("f.txt");
        touch(&f);
        assert_eq!(move_paths(&[f.clone()], dir.path()).unwrap(), vec![path_string(&f)]);
        assert!(f.exists());
    }

    #[test]
    fn move_and_rename() {
        let dir = tempfile::tempdir().unwrap();
        let f = dir.path().join("f.txt");
        touch(&f);
        let to = dir.path().join("to");
        fs::create_dir(&to).unwrap();
        let moved = move_paths(&[f.clone()], &to).unwrap();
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
        assert_eq!((entries[0].name.as_str(), entries[0].size, entries[0].is_dir), ("a.txt", 5, false));
        assert!(entries[1].is_dir);
        assert!(entries[0].modified.is_some());
    }

    #[test]
    fn create_dir_refuses_a_taken_name() {
        let dir = tempfile::tempdir().unwrap();
        assert!(create_dir(dir.path(), "new").is_ok());
        assert!(create_dir(dir.path(), "new").is_err());
    }
}
