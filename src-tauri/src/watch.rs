//! Folder watching (PRD F-14): the folders on screen are watched, without their subfolders,
//! and a change made by any program is reported once things go quiet for a moment, so a
//! big copy into a shown folder refreshes the list a few times, not once per file.

use notify::{Event, RecommendedWatcher, RecursiveMode, Watcher};
use std::collections::BTreeSet;
use std::path::PathBuf;
use std::sync::Mutex;
use std::sync::mpsc::{self, RecvTimeoutError};
use std::thread;
use std::time::Duration;

/// How long it must stay quiet before the changes are reported.
const QUIET: Duration = Duration::from_millis(300);

pub struct Watching {
    state: Mutex<State>,
}

struct State {
    watcher: RecommendedWatcher,
    dirs: Vec<PathBuf>,
}

impl Watching {
    /// Starts watching nothing; `on_change` gets the folders whose contents changed.
    pub fn new(on_change: impl Fn(Vec<String>) + Send + 'static) -> notify::Result<Self> {
        let (tx, rx) = mpsc::channel::<PathBuf>();
        let watcher = notify::recommended_watcher(move |res: notify::Result<Event>| {
            if let Ok(event) = res {
                for path in event.paths {
                    // The folder holding the item changed; a watched folder itself may have too.
                    if let Some(parent) = path.parent() {
                        let _ = tx.send(parent.to_path_buf());
                    }
                    let _ = tx.send(path);
                }
            }
        })?;
        thread::spawn(move || {
            while let Ok(first) = rx.recv() {
                let mut changed = BTreeSet::from([first]);
                loop {
                    match rx.recv_timeout(QUIET) {
                        Ok(p) => {
                            changed.insert(p);
                        }
                        Err(RecvTimeoutError::Timeout) => break,
                        Err(RecvTimeoutError::Disconnected) => return,
                    }
                }
                on_change(
                    changed
                        .iter()
                        .map(|p| p.to_string_lossy().into_owned())
                        .collect(),
                );
            }
        });
        Ok(Watching {
            state: Mutex::new(State {
                watcher,
                dirs: Vec::new(),
            }),
        })
    }

    /// Watches exactly `dirs` from now on. A folder that cannot be watched (gone, no access)
    /// is left out: the list still works, it only does not refresh by itself.
    pub fn set_dirs(&self, dirs: Vec<PathBuf>) {
        let mut state = self.state.lock().unwrap_or_else(|e| e.into_inner());
        let old = std::mem::take(&mut state.dirs);
        for dir in old.iter().filter(|d| !dirs.contains(d)) {
            let _ = state.watcher.unwatch(dir);
        }
        let mut now = Vec::new();
        for dir in dirs {
            if now.contains(&dir) {
                continue;
            }
            if old.contains(&dir)
                || state
                    .watcher
                    .watch(&dir, RecursiveMode::NonRecursive)
                    .is_ok()
            {
                now.push(dir);
            }
        }
        state.dirs = now;
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    #[test]
    fn a_new_file_in_a_watched_folder_is_reported_once_quiet() {
        let tmp = tempfile::tempdir().unwrap();
        let shown = tmp.path().join("보는 폴더");
        let other = tmp.path().join("다른 폴더");
        fs::create_dir(&shown).unwrap();
        fs::create_dir(&other).unwrap();
        let (tx, rx) = mpsc::channel();
        let watching = Watching::new(move |dirs| {
            let _ = tx.send(dirs);
        })
        .unwrap();
        watching.set_dirs(vec![shown.clone(), tmp.path().join("없는 폴더")]);

        fs::write(other.join("a.txt"), "x").unwrap();
        assert!(rx.recv_timeout(Duration::from_millis(800)).is_err());

        for i in 0..5 {
            fs::write(shown.join(format!("{i}.txt")), "x").unwrap();
        }
        let dirs = rx.recv_timeout(Duration::from_secs(5)).unwrap();
        let canon = |p: &std::path::Path| fs::canonicalize(p).unwrap();
        assert!(dirs.iter().any(|d| canon(d.as_ref()) == canon(&shown)));
        // Five files, one report.
        assert!(rx.recv_timeout(Duration::from_millis(800)).is_err());

        watching.set_dirs(vec![]);
        fs::write(shown.join("later.txt"), "x").unwrap();
        assert!(rx.recv_timeout(Duration::from_millis(800)).is_err());
    }
}
