mod fs_ops;

use fs_ops::{Drive, Entry};
use serde::Serialize;
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::{Duration, Instant};
use tauri::ipc::Channel;
use tauri_plugin_opener::OpenerExt;

/// Runs file-system work off the main thread so a slow disk or a big copy
/// does not freeze the window.
async fn blocking<T: Send + 'static>(
    work: impl FnOnce() -> Result<T, String> + Send + 'static,
) -> Result<T, String> {
    tauri::async_runtime::spawn_blocking(work)
        .await
        .map_err(|e| e.to_string())?
}

fn paths(list: Vec<String>) -> Vec<PathBuf> {
    list.into_iter().map(PathBuf::from).collect()
}

#[tauri::command]
async fn list_dir(path: String) -> Result<Vec<Entry>, String> {
    blocking(move || fs_ops::list_dir(path.as_ref()).map_err(|e| e.to_string())).await
}

#[tauri::command]
async fn drives() -> Result<Vec<Drive>, String> {
    blocking(|| Ok(fs_ops::drives())).await
}

#[tauri::command]
async fn is_dir(path: String) -> Result<bool, String> {
    blocking(move || Ok(fs_ops::is_dir(path.as_ref()))).await
}

#[tauri::command]
fn home_dir() -> String {
    fs_ops::home_dir()
}

#[tauri::command]
async fn create_dir(parent: String, name: String) -> Result<String, String> {
    blocking(move || fs_ops::create_dir(parent.as_ref(), &name)).await
}

#[tauri::command]
async fn rename(path: String, new_name: String) -> Result<String, String> {
    blocking(move || fs_ops::rename(path.as_ref(), &new_name)).await
}

/// What the progress window shows during a copy or move (PRD F-19).
#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct TransferProgress {
    done: u64,
    /// Files in the whole job; 0 when unknown (a move, which is usually instant).
    total: u64,
    current: String,
}

/// Set by the 취소 button, read before each file of the running copy or move.
#[derive(Default)]
struct CancelFlag(Arc<AtomicBool>);

struct ChannelProgress {
    channel: Channel<TransferProgress>,
    cancel: Arc<AtomicBool>,
    done: u64,
    total: u64,
    last: Instant,
}

impl fs_ops::Progress for ChannelProgress {
    fn cancelled(&self) -> bool {
        self.cancel.load(Ordering::Relaxed)
    }

    fn file_done(&mut self, path: &Path) {
        self.done += 1;
        // Thousands of small files a second would flood the window: about ten updates a second.
        if self.last.elapsed() >= Duration::from_millis(100) {
            self.last = Instant::now();
            let current = path
                .file_name()
                .map(|n| n.to_string_lossy().into_owned())
                .unwrap_or_default();
            let _ = self.channel.send(TransferProgress {
                done: self.done,
                total: self.total,
                current,
            });
        }
    }
}

fn progress(channel: Channel<TransferProgress>, flag: &CancelFlag) -> ChannelProgress {
    flag.0.store(false, Ordering::Relaxed);
    ChannelProgress {
        channel,
        cancel: flag.0.clone(),
        done: 0,
        total: 0,
        last: Instant::now(),
    }
}

#[tauri::command]
async fn copy_paths(
    sources: Vec<String>,
    dest: String,
    on_progress: Channel<TransferProgress>,
    flag: tauri::State<'_, CancelFlag>,
) -> Result<Vec<String>, String> {
    let mut progress = progress(on_progress, &flag);
    blocking(move || {
        let sources = paths(sources);
        progress.total = fs_ops::count_files(&sources);
        fs_ops::copy_paths(&sources, dest.as_ref(), &mut progress)
    })
    .await
}

#[tauri::command]
async fn move_paths(
    sources: Vec<String>,
    dest: String,
    on_progress: Channel<TransferProgress>,
    flag: tauri::State<'_, CancelFlag>,
) -> Result<Vec<String>, String> {
    let mut progress = progress(on_progress, &flag);
    blocking(move || fs_ops::move_paths(&paths(sources), dest.as_ref(), &mut progress)).await
}

#[tauri::command]
fn cancel_transfer(flag: tauri::State<'_, CancelFlag>) {
    flag.0.store(true, Ordering::Relaxed);
}

/// Deletes to the Windows recycle bin (never a permanent delete), so it can be restored there.
#[tauri::command]
async fn trash_paths(paths: Vec<String>) -> Result<(), String> {
    blocking(move || trash::delete_all(&paths).map_err(|e| e.to_string())).await
}

/// Opens a file with its default program (or a folder in Windows Explorer).
#[tauri::command]
fn open_path(app: tauri::AppHandle, path: String) -> Result<(), String> {
    app.opener()
        .open_path(path, None::<&str>)
        .map_err(|e| e.to_string())
}

/// Shows the item selected in Windows Explorer.
#[tauri::command]
fn reveal_path(app: tauri::AppHandle, path: String) -> Result<(), String> {
    app.opener()
        .reveal_item_in_dir(path)
        .map_err(|e| e.to_string())
}

/// Hands a file drag that left the window to Windows (PRD F-17), so the files can be
/// dropped on Windows Explorer, the desktop or another program, which copies them.
/// `DoDragDrop` runs its own loop until the drop, on the window's thread.
#[tauri::command]
fn start_drag(window: tauri::Window, paths: Vec<String>) -> Result<(), String> {
    let files = self::paths(paths);
    if files.is_empty() {
        return Ok(());
    }
    let target = window.clone();
    window
        .run_on_main_thread(move || {
            let icon = drag::Image::Raw(include_bytes!("../icons/32x32.png").to_vec());
            let options = drag::Options {
                mode: drag::DragMode::Copy,
                ..Default::default()
            };
            if let Err(e) = drag::start_drag(
                &target,
                drag::DragItem::Files(files),
                icon,
                |_, _| {},
                options,
            ) {
                eprintln!("drag failed: {e}");
            }
        })
        .map_err(|e| e.to_string())
}

/// Whether this is the portable exe rather than an installed copy. The installer leaves
/// `uninstall.exe` next to the app; the portable exe has none. Auto update runs the
/// installer, which would add an installed copy instead of updating the portable one,
/// so the portable exe skips it (AdvanceExplorer_Run.bat fetches the latest version instead).
#[tauri::command]
fn is_portable() -> bool {
    std::env::current_exe()
        .ok()
        .and_then(|exe| exe.parent().map(|dir| !dir.join("uninstall.exe").exists()))
        .unwrap_or(false)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(CancelFlag::default())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        // Checks GitHub Releases for a newer version (latest.json, signed).
        .plugin(tauri_plugin_updater::Builder::new().build())
        .invoke_handler(tauri::generate_handler![
            list_dir,
            drives,
            is_dir,
            home_dir,
            create_dir,
            rename,
            copy_paths,
            move_paths,
            cancel_transfer,
            trash_paths,
            open_path,
            reveal_path,
            start_drag,
            is_portable
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
