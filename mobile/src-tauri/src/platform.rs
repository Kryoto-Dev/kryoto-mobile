//! Android features are reached through Tauri's origin-checked IPC, never a
//! JavascriptInterface (which would also be exposed to challenge iframes).
#[cfg(target_os = "android")]
use tauri::Manager;

#[cfg(target_os = "android")]
struct Mobile(tauri::plugin::PluginHandle<tauri::Wry>);

#[cfg(target_os = "android")]
pub fn init() -> tauri::plugin::TauriPlugin<tauri::Wry> {
    tauri::plugin::Builder::new("mobile")
        .setup(|app, api| {
            app.manage(Mobile(
                api.register_android_plugin("to.kryo.mobile", "MobilePlugin")?,
            ));
            Ok(())
        })
        .build()
}

#[tauri::command]
pub async fn mobile_action(
    app: tauri::AppHandle,
    action: String,
    payload: serde_json::Value,
) -> Result<serde_json::Value, String> {
    if !matches!(
        action.as_str(),
        "configure"
            | "observe"
            | "poll"
            | "status"
            | "enable"
            | "settings"
            | "checkUpdate"
            | "installUpdate"
            | "chatNotify"
            | "chatPush"
            | "savePick"
            | "saveWrite"
            | "openSite"
    ) {
        return Err("Unknown mobile action.".into());
    }
    plugin(&app, &action, payload).await
}

/// A command of the Kotlin plugin. Also called from Rust for what the web
/// layer may not ask for directly: `installUpdateFile` (update_nodes.rs) takes
/// only the file the app fetched and checked itself.
pub(crate) async fn plugin(
    app: &tauri::AppHandle,
    action: &str,
    payload: serde_json::Value,
) -> Result<serde_json::Value, String> {
    #[cfg(target_os = "android")]
    {
        app.state::<Mobile>()
            .0
            .run_mobile_plugin_async(action, payload)
            .await
            .map_err(|e| e.to_string())
    }
    #[cfg(not(target_os = "android"))]
    {
        let _ = (app, action, payload);
        Err("This feature is available in the Android app.".into())
    }
}
