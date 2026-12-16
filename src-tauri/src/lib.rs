mod fs_ops;

use fs_ops::Entry;
use std::path::PathBuf;
use tauri_plugin_opener::OpenerExt;

/// Runs file-system work off the main thread so a slow disk or a big copy
/// does not freeze the window.
async fn blocking<T: Send + 'static>(work: impl FnOnce() -> Result<T, String> + Send + 'static) -> Result<T, String> {
    tauri::async_runtime::spawn_blocking(work).await.map_err(|e| e.to_string())?
}

fn paths(list: Vec<String>) -> Vec<PathBuf> {
    list.into_iter().map(PathBuf::from).collect()
}

#[tauri::command]
async fn list_dir(path: String) -> Result<Vec<Entry>, String> {
    blocking(move || fs_ops::list_dir(path.as_ref()).map_err(|e| e.to_string())).await
}

#[tauri::command]
fn drives() -> Vec<String> {
    fs_ops::drives()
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

#[tauri::command]
async fn copy_paths(sources: Vec<String>, dest: String) -> Result<Vec<String>, String> {
    blocking(move || fs_ops::copy_paths(&paths(sources), dest.as_ref())).await
}

#[tauri::command]
async fn move_paths(sources: Vec<String>, dest: String) -> Result<Vec<String>, String> {
    blocking(move || fs_ops::move_paths(&paths(sources), dest.as_ref())).await
}

/// Deletes to the Windows recycle bin (never a permanent delete), so it can be restored there.
#[tauri::command]
async fn trash_paths(paths: Vec<String>) -> Result<(), String> {
    blocking(move || trash::delete_all(&paths).map_err(|e| e.to_string())).await
}

/// Opens a file with its default program (or a folder in Windows Explorer).
#[tauri::command]
fn open_path(app: tauri::AppHandle, path: String) -> Result<(), String> {
    app.opener().open_path(path, None::<&str>).map_err(|e| e.to_string())
}

/// Shows the item selected in Windows Explorer.
#[tauri::command]
fn reveal_path(app: tauri::AppHandle, path: String) -> Result<(), String> {
    app.opener().reveal_item_in_dir(path).map_err(|e| e.to_string())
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
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        // Checks GitHub Releases for a newer version (latest.json, signed).
        .plugin(tauri_plugin_updater::Builder::new().build())
        .invoke_handler(tauri::generate_handler![
            list_dir,
            drives,
            home_dir,
            create_dir,
            rename,
            copy_paths,
            move_paths,
            trash_paths,
            open_path,
            reveal_path,
            is_portable
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
