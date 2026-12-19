//! The icons Windows shows for files, folders and drives (PRD V-10), as PNG data URLs.
//!
//! Most files share their type's icon, so those are asked for by extension and kept
//! once; programs, shortcuts, icon files, customized folders and drives have their own
//! icon and are asked for by path.

use serde::Deserialize;
use std::collections::HashMap;
use std::path::Path;
use std::sync::Mutex;

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct IconRequest {
    pub path: String,
    pub is_dir: bool,
}

/// What an icon is looked up by.
#[derive(Debug, Clone, PartialEq, Eq, Hash)]
pub enum IconKey {
    /// Every file with this (lower-case) extension; "" for none.
    Ext(String),
    /// Any ordinary folder.
    Folder,
    /// This one item.
    Path(String),
}

/// File types whose files each carry their own icon.
const OWN_ICON: &[&str] = &["exe", "lnk", "ico", "url", "scr", "cpl", "msc", "appref-ms"];

const READONLY: u32 = 0x1;
const SYSTEM: u32 = 0x4;

/// Picks the lookup for one item. `attributes` are its Windows file attributes: Windows
/// marks a folder that has its own icon (desktop.ini) read-only or system.
pub fn icon_key(path: &Path, is_dir: bool, attributes: u32) -> IconKey {
    if is_dir {
        let is_root = path.parent().is_none();
        if is_root || attributes & (READONLY | SYSTEM) != 0 {
            return IconKey::Path(path.to_string_lossy().into_owned());
        }
        return IconKey::Folder;
    }
    let ext = path
        .extension()
        .map(|e| e.to_string_lossy().to_lowercase())
        .unwrap_or_default();
    if OWN_ICON.contains(&ext.as_str()) {
        IconKey::Path(path.to_string_lossy().into_owned())
    } else {
        IconKey::Ext(ext)
    }
}

#[cfg(windows)]
fn attributes(path: &Path) -> u32 {
    use std::os::windows::fs::MetadataExt;
    std::fs::metadata(path)
        .map(|m| m.file_attributes())
        .unwrap_or(0)
}

#[cfg(not(windows))]
fn attributes(_path: &Path) -> u32 {
    0
}

/// Icons already made, by lookup and size, for the life of the app.
#[derive(Default)]
pub struct IconCache {
    made: Mutex<HashMap<(IconKey, bool), Option<String>>>,
}

impl IconCache {
    /// One data URL (or None) per request, in order. `large` asks for 32px instead of 16px.
    pub fn icons(&self, items: &[IconRequest], large: bool) -> Vec<Option<String>> {
        let _com = win::Com::init();
        items
            .iter()
            .map(|item| {
                let path = Path::new(&item.path);
                let attrs = if item.is_dir { attributes(path) } else { 0 };
                let key = icon_key(path, item.is_dir, attrs);
                if let Some(found) = self.made.lock().unwrap().get(&(key.clone(), large)) {
                    return found.clone();
                }
                let made = win::load(&key, large);
                self.made.lock().unwrap().insert((key, large), made.clone());
                made
            })
            .collect()
    }
}

fn png_data_url(width: u32, height: u32, rgba: &[u8]) -> Option<String> {
    use base64::Engine;
    let mut out = Vec::new();
    {
        let mut encoder = png::Encoder::new(&mut out, width, height);
        encoder.set_color(png::ColorType::Rgba);
        encoder.set_depth(png::BitDepth::Eight);
        let mut writer = encoder.write_header().ok()?;
        writer.write_image_data(rgba).ok()?;
    }
    Some(format!(
        "data:image/png;base64,{}",
        base64::engine::general_purpose::STANDARD.encode(out)
    ))
}

#[cfg(windows)]
mod win {
    use super::{IconKey, png_data_url};
    use std::ffi::c_void;
    use std::mem::{size_of, zeroed};
    use std::ptr::{null, null_mut};
    use windows_sys::Win32::Graphics::Gdi::{
        BI_RGB, BITMAP, BITMAPINFO, BITMAPINFOHEADER, CreateCompatibleDC, DIB_RGB_COLORS, DeleteDC,
        DeleteObject, GetDIBits, GetObjectW, HBITMAP,
    };
    use windows_sys::Win32::Storage::FileSystem::{
        FILE_ATTRIBUTE_DIRECTORY, FILE_ATTRIBUTE_NORMAL,
    };
    use windows_sys::Win32::System::Com::{
        COINIT_APARTMENTTHREADED, CoInitializeEx, CoUninitialize,
    };
    use windows_sys::Win32::UI::Shell::{
        SHFILEINFOW, SHGFI_ICON, SHGFI_LARGEICON, SHGFI_SMALLICON, SHGFI_USEFILEATTRIBUTES,
        SHGetFileInfoW,
    };
    use windows_sys::Win32::UI::WindowsAndMessaging::{DestroyIcon, GetIconInfo, HICON, ICONINFO};

    /// The shell needs COM on the calling thread; undone when dropped.
    pub struct Com(bool);

    impl Com {
        pub fn init() -> Self {
            // S_OK and S_FALSE (already on) both need a matching CoUninitialize.
            Com(unsafe { CoInitializeEx(null(), COINIT_APARTMENTTHREADED as _) } >= 0)
        }
    }

    impl Drop for Com {
        fn drop(&mut self) {
            if self.0 {
                unsafe { CoUninitialize() };
            }
        }
    }

    fn wide(s: &str) -> Vec<u16> {
        s.encode_utf16().chain(Some(0)).collect()
    }

    pub fn load(key: &IconKey, large: bool) -> Option<String> {
        let size = if large {
            SHGFI_LARGEICON
        } else {
            SHGFI_SMALLICON
        };
        let (name, attrs, flags) = match key {
            IconKey::Path(path) => (path.clone(), 0, SHGFI_ICON | size),
            IconKey::Folder => (
                "folder".to_string(),
                FILE_ATTRIBUTE_DIRECTORY,
                SHGFI_ICON | size | SHGFI_USEFILEATTRIBUTES,
            ),
            IconKey::Ext(ext) => (
                format!("file.{ext}"),
                FILE_ATTRIBUTE_NORMAL,
                SHGFI_ICON | size | SHGFI_USEFILEATTRIBUTES,
            ),
        };
        let name = wide(&name);
        unsafe {
            let mut info: SHFILEINFOW = zeroed();
            let found = SHGetFileInfoW(
                name.as_ptr(),
                attrs,
                &mut info,
                size_of::<SHFILEINFOW>() as u32,
                flags,
            );
            if found == 0 || info.hIcon.is_null() {
                return None;
            }
            let png = icon_png(info.hIcon);
            DestroyIcon(info.hIcon);
            png
        }
    }

    /// Reads an icon's pixels (top-down BGRA) and makes a PNG of them.
    unsafe fn icon_png(icon: HICON) -> Option<String> {
        unsafe {
            let mut info: ICONINFO = zeroed();
            if GetIconInfo(icon, &mut info) == 0 {
                return None;
            }
            let png = pixels(info.hbmColor, info.hbmMask)
                .and_then(|(w, h, rgba)| png_data_url(w, h, &rgba));
            if !info.hbmColor.is_null() {
                DeleteObject(info.hbmColor as _);
            }
            if !info.hbmMask.is_null() {
                DeleteObject(info.hbmMask as _);
            }
            png
        }
    }

    unsafe fn bits(dc: *mut c_void, bitmap: HBITMAP, w: i32, h: i32) -> Option<Vec<u8>> {
        unsafe {
            let mut bi: BITMAPINFO = zeroed();
            bi.bmiHeader.biSize = size_of::<BITMAPINFOHEADER>() as u32;
            bi.bmiHeader.biWidth = w;
            bi.bmiHeader.biHeight = -h;
            bi.bmiHeader.biPlanes = 1;
            bi.bmiHeader.biBitCount = 32;
            bi.bmiHeader.biCompression = BI_RGB as _;
            let mut px = vec![0u8; (w * h * 4) as usize];
            let rows = GetDIBits(
                dc as _,
                bitmap,
                0,
                h as u32,
                px.as_mut_ptr() as *mut c_void,
                &mut bi,
                DIB_RGB_COLORS,
            );
            (rows != 0).then_some(px)
        }
    }

    unsafe fn pixels(color: HBITMAP, mask: HBITMAP) -> Option<(u32, u32, Vec<u8>)> {
        unsafe {
            if color.is_null() {
                return None;
            }
            let mut bm: BITMAP = zeroed();
            if GetObjectW(
                color as _,
                size_of::<BITMAP>() as i32,
                &mut bm as *mut _ as *mut c_void,
            ) == 0
            {
                return None;
            }
            let (w, h) = (bm.bmWidth, bm.bmHeight);
            if w <= 0 || h <= 0 || w > 256 || h > 256 {
                return None;
            }
            let dc = CreateCompatibleDC(null_mut());
            let mut px = bits(dc as _, color, w, h);
            // Old icons have no alpha: their mask says which pixels show.
            if let Some(px) = px.as_mut()
                && px.chunks(4).all(|p| p[3] == 0)
                && !mask.is_null()
                && let Some(m) = bits(dc as _, mask, w, h)
            {
                for (p, m) in px.chunks_mut(4).zip(m.chunks(4)) {
                    p[3] = if m[0] == 0 { 255 } else { 0 };
                }
            }
            DeleteDC(dc);
            let mut px = px?;
            for p in px.chunks_mut(4) {
                p.swap(0, 2);
            }
            Some((w as u32, h as u32, px))
        }
    }
}

#[cfg(not(windows))]
mod win {
    use super::IconKey;

    pub struct Com;

    impl Com {
        pub fn init() -> Self {
            Com
        }
    }

    pub fn load(_key: &IconKey, _large: bool) -> Option<String> {
        None
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn files_share_their_type_icon_but_programs_and_special_folders_do_not() {
        let key = |p: &str, dir: bool, attrs: u32| icon_key(Path::new(p), dir, attrs);
        assert_eq!(key(r"C:\a\Notes.TXT", false, 0), IconKey::Ext("txt".into()));
        assert_eq!(key(r"C:\a\Makefile", false, 0), IconKey::Ext(String::new()));
        assert_eq!(
            key(r"C:\a\app.exe", false, 0),
            IconKey::Path(r"C:\a\app.exe".into())
        );
        assert_eq!(
            key(r"C:\a\x.lnk", false, 0),
            IconKey::Path(r"C:\a\x.lnk".into())
        );
        assert_eq!(key(r"C:\a\b", true, 0x10), IconKey::Folder);
        assert_eq!(
            key(r"C:\a\Desktop", true, 0x10 | READONLY),
            IconKey::Path(r"C:\a\Desktop".into())
        );
        assert_eq!(key("C:\\", true, 0x10), IconKey::Path("C:\\".into()));
    }

    #[cfg(windows)]
    #[test]
    fn windows_gives_png_icons_and_they_are_kept() {
        let dir = tempfile::tempdir().unwrap();
        std::fs::write(dir.path().join("a.txt"), "x").unwrap();
        let cache = IconCache::default();
        let items = vec![
            IconRequest {
                path: dir.path().join("a.txt").to_string_lossy().into(),
                is_dir: false,
            },
            IconRequest {
                path: dir.path().to_string_lossy().into(),
                is_dir: true,
            },
        ];
        let icons = cache.icons(&items, false);
        assert!(icons.iter().all(|i| {
            i.as_deref()
                .is_some_and(|u| u.starts_with("data:image/png;base64,"))
        }));
        assert_eq!(cache.made.lock().unwrap().len(), 2);
        assert_eq!(cache.icons(&items, false), icons);
    }
}
