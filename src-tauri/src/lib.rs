use serde::Serialize;

#[derive(Serialize)]
struct AppRuntimeInfo {
    name: &'static str,
    version: &'static str,
    package_id: &'static str,
    platform: &'static str,
}

#[tauri::command]
fn get_runtime_info() -> AppRuntimeInfo {
    AppRuntimeInfo {
        name: "QURVANTA",
        version: env!("CARGO_PKG_VERSION"),
        package_id: "com.qurvanta.app",
        platform: std::env::consts::OS,
    }
}

#[cfg(target_os = "android")]
fn google_auth_plugin<R: tauri::Runtime>() -> tauri::plugin::TauriPlugin<R> {
    tauri::plugin::Builder::new("google-auth")
        .setup(|_app, api| {
            let _handle = api.register_android_plugin("com.qurvanta.app", "GoogleAuthPlugin")?;
            Ok(())
        })
        .build()
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default().invoke_handler(tauri::generate_handler![get_runtime_info]);

    #[cfg(target_os = "android")]
    let builder = builder.plugin(google_auth_plugin());

    builder
        .run(tauri::generate_context!())
        .expect("error while running QURVANTA application");
}
