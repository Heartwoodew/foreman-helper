//! Where a link in the Field Helper window is allowed to go.
//! The bundled app stays in the window. Mail and other websites open outside it.

use std::ffi::{OsStr, OsString};
use std::path::{Path, PathBuf};
use url::Url;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Destination {
    /// Load this URL in the Field Helper window.
    InApp,
    /// Open the system browser or mail client, and do not navigate the window.
    External,
    /// Drop the navigation. Used for schemes such as javascript:.
    Ignore,
}

pub fn classify(url: &Url) -> Destination {
    match url.scheme() {
        "mailto" | "tel" | "sms" => Destination::External,
        "blob" | "data" | "about" | "tauri" | "asset" | "ipc" => Destination::InApp,
        "https" | "http" => classify_web(url),
        _ => Destination::Ignore,
    }
}

fn classify_web(url: &Url) -> Destination {
    let Some(host) = url.host_str() else {
        return Destination::Ignore;
    };
    let host = host.to_ascii_lowercase();
    // The bundled app and Tauri's asset host. Tile and weather requests are fetches, not navigations.
    if host == "tauri.localhost" || host == "asset.localhost" || host == "127.0.0.1" || host == "localhost" {
        return Destination::InApp;
    }
    Destination::External
}

pub fn downloads_dir() -> Option<PathBuf> {
    if let Some(dir) = env_dir("USERPROFILE") {
        return Some(dir);
    }
    env_dir("HOME")
}

fn env_dir(key: &str) -> Option<PathBuf> {
    let base = std::env::var_os(key)?;
    let dir = PathBuf::from(base).join("Downloads");
    dir.is_dir().then_some(dir)
}

pub fn place_download(suggested: &Path, downloads: &Path) -> PathBuf {
    let name = safe_name(suggested.file_name());
    let direct = downloads.join(&name);
    if !direct.exists() {
        return direct;
    }
    let path = Path::new(&name);
    let stem = path.file_stem().unwrap_or(OsStr::new("Field-Helper-download"));
    let ext = path.extension();
    for n in 2..1000 {
        let mut candidate = OsString::from(format!("{} ({n})", stem.to_string_lossy()));
        if let Some(ext) = ext {
            candidate.push(".");
            candidate.push(ext);
        }
        let path = downloads.join(&candidate);
        if !path.exists() {
            return path;
        }
    }
    direct
}

fn safe_name(name: Option<&OsStr>) -> OsString {
    let Some(name) = name else {
        return OsString::from("Field-Helper-download");
    };
    let text = name.to_string_lossy();
    if text.is_empty() || text == "." || text == ".." || text.contains(['/', '\\', ':']) {
        return OsString::from("Field-Helper-download");
    }
    OsString::from(text.as_ref())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn url(value: &str) -> Url {
        Url::parse(value).expect(value)
    }

    #[test]
    fn the_bundled_app_stays_in_the_window() {
        assert_eq!(classify(&url("http://tauri.localhost/")), Destination::InApp);
        assert_eq!(classify(&url("http://tauri.localhost/index.html")), Destination::InApp);
        assert_eq!(classify(&url("http://127.0.0.1:5173/")), Destination::InApp);
        assert_eq!(classify(&url("blob:http://tauri.localhost/8b0b0b0b-0000-4000-8000-000000000000")), Destination::InApp);
        assert_eq!(classify(&url("about:blank")), Destination::InApp);
    }

    #[test]
    fn mail_and_other_sites_leave_the_window() {
        assert_eq!(classify(&url("mailto:alex@example.com?subject=Daily%20log")), Destination::External);
        assert_eq!(classify(&url("https://github.com/Heartwoodew/foreman-helper")), Destination::External);
        assert_eq!(classify(&url("https://www.google.com/maps")), Destination::External);
        assert_eq!(classify(&url("javascript:alert(1)")), Destination::Ignore);
    }

    #[test]
    fn downloads_use_the_suggested_name_without_overwriting() {
        let dir = std::env::temp_dir().join(format!("field-helper-dl-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let first = place_download(Path::new("diary.csv"), &dir);
        assert_eq!(first, dir.join("diary.csv"));
        std::fs::write(&first, "a").unwrap();
        let second = place_download(Path::new("/tmp/nested/diary.csv"), &dir);
        assert_eq!(second, dir.join("diary (2).csv"));
        assert_eq!(place_download(Path::new(".."), &dir), dir.join("Field-Helper-download"));
        let _ = std::fs::remove_dir_all(&dir);
    }
}
