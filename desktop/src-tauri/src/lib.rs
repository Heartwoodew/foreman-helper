mod nav;
mod trimble;

use nav::{classify, downloads_dir, place_download, Destination};
use tauri::webview::DownloadEvent;
use tauri::{Manager, WebviewUrl, WebviewWindowBuilder};
use tauri_plugin_updater::UpdaterExt;

/// The Windows program loads the bundled Field Helper. Records stay in this WebView2 profile.
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.unminimize();
                let _ = window.show();
                let _ = window.set_focus();
            }
        }))
        .plugin(
            tauri_plugin_window_state::Builder::default()
                .with_state_flags(
                    tauri_plugin_window_state::StateFlags::SIZE
                        | tauri_plugin_window_state::StateFlags::POSITION
                        | tauri_plugin_window_state::StateFlags::MAXIMIZED,
                )
                .build(),
        )
        .plugin(tauri_plugin_updater::Builder::new().build())
        .invoke_handler(tauri::generate_handler![trimble::trimble_connect])
        .setup(|app| {
            build_main(app.handle())?;
            let handle = app.handle().clone();
            tauri::async_runtime::spawn(async move {
                check_update(handle).await;
            });
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("Field Helper failed to start");
}

fn build_main(app: &tauri::AppHandle) -> tauri::Result<tauri::WebviewWindow> {
    let builder = WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
        .title("Field Helper")
        .inner_size(1280.0, 800.0)
        .min_inner_size(1100.0, 720.0)
        // The phone page is the earth theme. A dark Windows setting was
        // restyling the webview, so the window stays on that light scheme.
        .theme(Some(tauri::Theme::Light))
        .background_color(tauri::window::Color(0xe8, 0xed, 0xf2, 255))
        .resizable(true)
        .center()
        .focused(true)
        .initialization_script("window.__FIELD_HELPER_DESKTOP__ = true;")
        .on_navigation(|url| match classify(url) {
            Destination::InApp => true,
            Destination::External => {
                let _ = open::that_detached(url.as_str());
                false
            }
            Destination::Ignore => false,
        })
        .on_new_window(|url, _features| match classify(&url) {
            Destination::InApp => tauri::webview::NewWindowResponse::Allow,
            Destination::External => {
                let _ = open::that_detached(url.as_str());
                tauri::webview::NewWindowResponse::Deny
            }
            Destination::Ignore => tauri::webview::NewWindowResponse::Deny
        })
        .on_download(|_webview, event| {
            if let DownloadEvent::Requested { destination, .. } = event {
                if let Some(dir) = downloads_dir() {
                    *destination = place_download(destination, &dir);
                }
            }
            true
        });
    builder.build()
}

async fn check_update(app: tauri::AppHandle) {
    let updater = match app.updater() {
        Ok(updater) => updater,
        Err(err) => {
            eprintln!("Field Helper updater is not available: {err}");
            return;
        }
    };
    match updater.check().await {
        Ok(Some(update)) => {
            eprintln!("Field Helper update {} is ready", update.version);
            if let Err(err) = update.download_and_install(|_, _| {}, || {}).await {
                eprintln!("Field Helper update failed: {err}");
                return;
            }
            app.restart();
        }
        Ok(None) => {}
        Err(err) => eprintln!("Field Helper update check skipped: {err}"),
    }
}
