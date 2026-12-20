//! "Open with" (PRD F-23): Windows' own "choose an app" dialog for one file, as in Explorer.

/// HRESULT_FROM_WIN32(ERROR_CANCELLED): the user closed the dialog without picking an app.
#[cfg(windows)]
const CANCELLED: i32 = 0x8007_04C7_u32 as i32;

/// Shows the dialog over `owner` and opens the file with the app the user picks. Blocks until
/// the dialog closes, so call it off the main thread. "Always use this app" is the user's own
/// choice in that dialog and changes the Windows file association, as it does in Explorer.
#[cfg(windows)]
pub fn open_with(path: &str, owner: isize) -> Result<(), String> {
    use std::ptr::null;
    use windows_sys::Win32::System::Com::{
        COINIT_APARTMENTTHREADED, CoInitializeEx, CoUninitialize,
    };
    use windows_sys::Win32::UI::Shell::{
        OAIF_ALLOW_REGISTRATION, OAIF_EXEC, OAIF_REGISTER_EXT, OPENASINFO, SHOpenWithDialog,
    };

    if !std::path::Path::new(path).is_file() {
        return Err(format!("'{path}' 파일을 찾을 수 없습니다."));
    }
    let wide: Vec<u16> = path.encode_utf16().chain(Some(0)).collect();
    let info = OPENASINFO {
        pcszFile: wide.as_ptr(),
        pcszClass: null(),
        oaifInFlags: OAIF_ALLOW_REGISTRATION | OAIF_REGISTER_EXT | OAIF_EXEC,
    };
    // The dialog is a shell UI and wants a single-threaded apartment on this thread.
    let com = unsafe { CoInitializeEx(null(), COINIT_APARTMENTTHREADED as _) } >= 0;
    let hr = unsafe { SHOpenWithDialog(owner as _, &info) };
    if com {
        unsafe { CoUninitialize() };
    }
    match hr {
        0 | CANCELLED => Ok(()),
        _ => Err(format!(
            "연결 프로그램 창을 열지 못했습니다 (0x{:08X}).",
            hr as u32
        )),
    }
}

#[cfg(not(windows))]
pub fn open_with(_path: &str, _owner: isize) -> Result<(), String> {
    Err("연결 프로그램은 Windows 에서만 됩니다.".into())
}

#[cfg(all(test, windows))]
mod tests {
    #[test]
    fn a_missing_file_is_an_error_before_any_dialog() {
        let dir = std::env::temp_dir().join("advexp-open-with-test-missing.txt");
        let err = super::open_with(dir.to_str().unwrap(), 0).unwrap_err();
        assert!(err.contains("찾을 수 없습니다"));
    }

    /// Manual check: shows the real dialog for the file in ADVEXP_OPEN_WITH_FILE; cancel it.
    /// `cargo test open_with_dialog -- --ignored`
    #[test]
    #[ignore]
    fn open_with_dialog() {
        let path = std::env::var("ADVEXP_OPEN_WITH_FILE").expect("ADVEXP_OPEN_WITH_FILE");
        super::open_with(&path, 0).unwrap();
    }
}
