//! ZIP compress and extract (PRD F-11, as in 021). Nothing is ever overwritten: a taken
//! name gets a number, like a copy. An archive that fails or is cancelled half way is removed,
//! since it is a file this command was writing, not one of the user's.

use crate::fs_ops::{self, CANCELLED, Progress, describe, free_target, path_string};
use std::fs::{self, File};
use std::io::{self, BufWriter};
use std::path::{Path, PathBuf};
use zip::write::SimpleFileOptions;
use zip::{CompressionMethod, ZipArchive, ZipWriter};

/// Packs `sources` into `dir\name.zip` (numbered if taken). Returns the archive's path.
pub fn zip_paths(
    sources: &[PathBuf],
    dir: &Path,
    name: &str,
    progress: &mut dyn Progress,
) -> Result<String, String> {
    fs_ops::check_name(name)?;
    let target = free_target(dir, &format!("{}.zip", name.trim()), false);
    let file = File::create(&target).map_err(|e| e.to_string())?;
    let mut writer = ZipWriter::new(BufWriter::new(file));
    let options = SimpleFileOptions::default()
        .compression_method(CompressionMethod::Deflated)
        .large_file(true);
    let target_real = fs::canonicalize(&target).ok();
    let result = fs_ops::walk(sources, progress, &mut |path, rel, is_dir| {
        if is_dir {
            writer.add_directory(format!("{rel}/"), options)?;
            return Ok(());
        }
        // The archive being written may lie in a folder being packed: leave it out.
        if target_real.is_some() && fs::canonicalize(path).ok() == target_real {
            return Ok(());
        }
        writer.start_file(rel, options)?;
        io::copy(&mut File::open(path)?, &mut writer)?;
        Ok(())
    })
    .and_then(|()| writer.finish().map(|_| ()).map_err(|e| e.to_string()));
    match result {
        Ok(()) => Ok(path_string(&target)),
        Err(e) => {
            let _ = fs::remove_file(&target);
            Err(e)
        }
    }
}

/// How many items `zip` holds (for the progress bar).
pub fn count_entries(zip: &Path) -> u64 {
    File::open(zip)
        .ok()
        .and_then(|f| ZipArchive::new(f).ok())
        .map_or(0, |a| a.len() as u64)
}

/// Unpacks `zip`: into its own folder (`into_folder` false) or into a new folder named after it.
/// Returns the paths made at the top: the new folder, or the items put next to the archive.
pub fn unzip(
    zip: &Path,
    into_folder: bool,
    progress: &mut dyn Progress,
) -> Result<Vec<String>, String> {
    let dir = zip.parent().ok_or("압축 파일의 폴더를 찾을 수 없습니다.")?;
    let file = File::open(zip).map_err(|e| e.to_string())?;
    let mut archive =
        ZipArchive::new(file).map_err(|e| format!("ZIP 파일을 읽을 수 없습니다: {e}"))?;
    let (base, made_folder) = if into_folder {
        let stem = zip
            .file_stem()
            .map(|s| s.to_string_lossy().into_owned())
            .unwrap_or_else(|| "압축 해제".into());
        let folder = free_target(dir, &stem, true);
        fs::create_dir(&folder).map_err(|e| e.to_string())?;
        (folder, true)
    } else {
        (dir.to_path_buf(), false)
    };
    // Top-level names already taken get a number, once, so an item and what it holds stay together.
    let mut renamed: Vec<(String, PathBuf)> = Vec::new();
    let mut top: Vec<PathBuf> = Vec::new();
    let mut run = || -> Result<(), String> {
        for i in 0..archive.len() {
            if progress.cancelled() {
                return Err(CANCELLED.into());
            }
            let mut entry = archive.by_index(i).map_err(|e| e.to_string())?;
            // `enclosed_name` refuses names like `..\..\x` that would write outside the folder.
            let Some(inner) = entry.enclosed_name() else {
                continue;
            };
            let mut parts = inner.components();
            let Some(first) = parts.next() else { continue };
            let first = first.as_os_str().to_string_lossy().into_owned();
            let rest: PathBuf = parts.collect();
            let is_dir = entry.is_dir() || !rest.as_os_str().is_empty();
            let root = match renamed.iter().find(|(n, _)| n.eq_ignore_ascii_case(&first)) {
                Some((_, p)) => p.clone(),
                None => {
                    let p = free_target(&base, &first, is_dir);
                    renamed.push((first.clone(), p.clone()));
                    top.push(p.clone());
                    p
                }
            };
            let out = if rest.as_os_str().is_empty() {
                root
            } else {
                root.join(&rest)
            };
            if entry.is_dir() {
                fs::create_dir_all(&out).map_err(|e| describe(&first, e))?;
                continue;
            }
            if let Some(parent) = out.parent() {
                fs::create_dir_all(parent).map_err(|e| describe(&first, e))?;
            }
            // A clash inside a folder that already existed gets a number too.
            let name = out
                .file_name()
                .map(|n| n.to_string_lossy().into_owned())
                .unwrap_or_default();
            let out = free_target(out.parent().unwrap_or(&base), &name, false);
            let mut target = File::create(&out).map_err(|e| describe(&name, e))?;
            io::copy(&mut entry, &mut target).map_err(|e| describe(&name, e))?;
            progress.file_done(&out);
        }
        Ok(())
    };
    run()?;
    if made_folder {
        return Ok(vec![path_string(&base)]);
    }
    Ok(top.iter().map(|p| path_string(p)).collect())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::fs_ops::Silent;

    fn write(p: &Path, text: &str) {
        fs::create_dir_all(p.parent().unwrap()).unwrap();
        fs::write(p, text).unwrap();
    }

    #[test]
    fn zip_and_unzip_keep_folders_and_never_overwrite() {
        let tmp = tempfile::tempdir().unwrap();
        let src = tmp.path().join("작업");
        write(&src.join("a.txt"), "에이");
        write(&src.join("안쪽").join("b.txt"), "비");
        fs::create_dir(src.join("빈 폴더")).unwrap();
        write(&tmp.path().join("c.txt"), "씨");
        let sources = vec![src.clone(), tmp.path().join("c.txt")];

        let zip = zip_paths(&sources, tmp.path(), "묶음", &mut Silent).unwrap();
        assert!(zip.ends_with("묶음.zip"));
        let again = zip_paths(&sources, tmp.path(), "묶음", &mut Silent).unwrap();
        assert!(again.ends_with("묶음 (2).zip"));
        assert_eq!(count_entries(Path::new(&zip)), 6);

        // Into a new folder named after the archive.
        let made = unzip(Path::new(&zip), true, &mut Silent).unwrap();
        let out = PathBuf::from(&made[0]);
        assert_eq!(out, tmp.path().join("묶음"));
        assert_eq!(
            fs::read_to_string(out.join("작업").join("안쪽").join("b.txt")).unwrap(),
            "비"
        );
        assert!(out.join("작업").join("빈 폴더").is_dir());
        assert_eq!(fs::read_to_string(out.join("c.txt")).unwrap(), "씨");

        // Next to the archive: the taken names get a number, the originals stay as they were.
        let top = unzip(Path::new(&zip), false, &mut Silent).unwrap();
        assert_eq!(fs::read_to_string(src.join("a.txt")).unwrap(), "에이");
        assert!(top.iter().any(|p| p.ends_with("작업 (2)")));
        assert!(top.iter().any(|p| p.ends_with("c (2).txt")));
        assert_eq!(
            fs::read_to_string(tmp.path().join("작업 (2)").join("a.txt")).unwrap(),
            "에이"
        );
    }

    #[test]
    fn an_archive_inside_the_packed_folder_leaves_itself_out() {
        let tmp = tempfile::tempdir().unwrap();
        write(&tmp.path().join("a.txt"), "에이");
        let zip = zip_paths(&[tmp.path().to_path_buf()], tmp.path(), "자기", &mut Silent).unwrap();
        let file = File::open(&zip).unwrap();
        let archive = ZipArchive::new(file).unwrap();
        assert!(
            archive
                .file_names()
                .all(|n| n.map_or(true, |n| !n.ends_with("자기.zip")))
        );
    }

    #[test]
    fn names_that_climb_out_are_skipped() {
        let tmp = tempfile::tempdir().unwrap();
        let zip = tmp.path().join("나쁜.zip");
        let mut w = ZipWriter::new(File::create(&zip).unwrap());
        w.start_file("../밖.txt", SimpleFileOptions::default())
            .unwrap();
        io::Write::write_all(&mut w, b"x").unwrap();
        w.start_file("안.txt", SimpleFileOptions::default())
            .unwrap();
        w.finish().unwrap();
        let top = unzip(&zip, false, &mut Silent).unwrap();
        assert_eq!(top.len(), 1);
        assert!(!tmp.path().parent().unwrap().join("밖.txt").exists());
    }

    struct CancelAt(u64, u64);
    impl Progress for CancelAt {
        fn cancelled(&self) -> bool {
            self.0 >= self.1
        }
        fn file_done(&mut self, _: &Path) {
            self.0 += 1;
        }
    }

    #[test]
    fn a_cancelled_zip_leaves_no_archive() {
        let tmp = tempfile::tempdir().unwrap();
        let src = tmp.path().join("많음");
        for i in 0..5 {
            write(&src.join(format!("{i}.txt")), "x");
        }
        let err = zip_paths(&[src], tmp.path(), "중단", &mut CancelAt(0, 2)).unwrap_err();
        assert_eq!(err, CANCELLED);
        assert!(!tmp.path().join("중단.zip").exists());
    }
}
