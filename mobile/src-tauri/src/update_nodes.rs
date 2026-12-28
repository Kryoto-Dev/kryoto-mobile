//! Kryoto Mobile's update from the Kryoto Nodes, for when GitHub (the normal
//! source, MobileUpdater.kt) does not answer (kryoto-node docs/CONTRACT.md,
//! decisions 19 to 21). `nodes.rs` finds the newest valid signed directory and
//! `apps.mobile.android-<abi>` in its catalog root, for the phone's ABIs in
//! `Build.SUPPORTED_ABIS` order (decision 29); only when that version is newer
//! than this app, the APK comes from the nodes over pinned TLS and is checked
//! against its SHA-256 and size. Then Kotlin's `installUpdateFile` runs the
//! same checks as a GitHub update (package, newer version, the installed app's
//! signing key) before Android is asked to install it. A file that fails is
//! deleted and never installed.
//!
//! Kryoto Mobile Preview has no nodes update: the catalog has no Preview
//! channel.

use std::io::Read as _;
use std::path::{Path, PathBuf};

use serde::Serialize;
use tauri::Manager as _;

use crate::nodes;

/// The copy of the directory built into the release (`null` until the owner's
/// root key exists; Kryoto Desktop has the same `resources/nodes-directory.json`).
const BUILT_IN: &str = include_str!("../resources/nodes-directory.json");
const APP: &str = "mobile";
/// Where the checked APK is written: the app's cache folder, the only place
/// `installUpdateFile` takes a file from (and FileProvider's `cache-path`).
const APK: &str = "kryoto-update-nodes.apk";
/// The newest directory seen, kept in the app's data folder.
const KEPT: &str = "nodes-directory.json";

/// Kryoto Mobile Preview (built with KRYOTO_CHANNEL=preview) updates only from
/// its own pre-release.
const PREVIEW: bool = match option_env!("KRYOTO_CHANNEL") {
    Some(c) => crate::same(c, "preview"),
    None => false,
};

#[derive(Debug, Serialize, PartialEq, Eq)]
pub struct NodesUpdate {
    available: bool,
    version: String,
    notes: String,
}

/// The APKs a release has, one per ABI (CONTRACT.md, decision 29).
const ABIS: &[&str] = &["arm64-v8a", "armeabi-v7a", "x86_64"];

/// The catalog platforms this phone can install, best first: its
/// `Build.SUPPORTED_ABIS` that a release has an APK for, as `android-<abi>`.
fn platforms_for(abis: &[String]) -> Vec<String> {
    let mut out: Vec<String> = Vec::new();
    for abi in abis {
        let p = format!("android-{abi}");
        if ABIS.contains(&abi.as_str()) && !out.contains(&p) {
            out.push(p);
        }
    }
    out
}

/// The phone's ABIs, best first, from Android.
async fn supported_abis(app: &tauri::AppHandle) -> Result<Vec<String>, String> {
    let answer = crate::platform::plugin(app, "supportedAbis", serde_json::json!({})).await?;
    Ok(answer["abis"].as_array().map(|a| a.iter().filter_map(|v| v.as_str().map(str::to_string)).collect()).unwrap_or_default())
}

/// kryo.to, or in a debug build the local site it was built against.
fn site() -> String {
    #[cfg(debug_assertions)]
    if let Some(dev) = crate::DEV_API.filter(|d| nodes::host_ok(d)) {
        return dev.trim_end_matches('/').to_string();
    }
    nodes::SITE.to_string()
}

/// A file already in the cache from an earlier try (Android asked for
/// "install unknown apps" first, say) that is exactly this release's APK.
fn already_fetched(path: &Path, release: &nodes::AppRelease) -> bool {
    let Some(want) = release.object.strip_prefix("app/").and_then(nodes::key_from_hex) else { return false };
    let Ok(mut file) = std::fs::File::open(path) else { return false };
    if file.metadata().map(|m| m.len()).ok() != Some(release.size) {
        return false;
    }
    let mut hash = ring::digest::Context::new(&ring::digest::SHA256);
    let mut buf = vec![0u8; 64 * 1024];
    loop {
        match file.read(&mut buf) {
            Ok(0) => break,
            Ok(n) => hash.update(&buf[..n]),
            Err(_) => return false,
        }
    }
    hash.finish().as_ref() == want
}

/// Check the Kryoto Nodes for a newer Kryoto Mobile (`install` false), or
/// fetch it and hand it to Android's installer (`install` true). Called by the
/// web layer when GitHub did not answer, with Settings > How Kryoto connects as
/// `connect`: "kryoto" (Only Kryoto's servers) asks no node at all.
#[tauri::command]
pub async fn nodes_update(app: tauri::AppHandle, install: bool, connect: Option<String>) -> Result<NodesUpdate, String> {
    let connect = nodes::Connect::from_setting(connect.as_deref().unwrap_or_default());
    if !connect.uses_nodes() {
        return Err(nodes::KRYOTO_ONLY.into());
    }
    if !cfg!(target_os = "android") {
        return Err("This feature is available in the Android app.".into());
    }
    if PREVIEW {
        return Err("Kryoto Preview updates from its own release only.".into());
    }
    let running = app.package_info().version.to_string();
    let none = NodesUpdate { available: false, version: running.clone(), notes: String::new() };
    let platforms = platforms_for(&supported_abis(&app).await?);
    if platforms.is_empty() {
        return Ok(none);
    }
    let paths = app.path();
    let kept: PathBuf = paths.app_data_dir().map_err(|e| e.to_string())?.join(KEPT);
    let user_agent = format!("Kryoto-Mobile/{running}");
    let sources = nodes::Sources { connect, site: site(), worker: String::new(), kept, built_in: BUILT_IN, user_agent: user_agent.clone() };
    let Some(found) = nodes::find_update(&sources, APP, &platforms, &running).await? else { return Ok(none) };
    let update = NodesUpdate { available: true, version: found.release.version.clone(), notes: found.release.notes.clone() };
    if !install {
        return Ok(update);
    }
    let cache = paths.app_cache_dir().map_err(|e| e.to_string())?;
    std::fs::create_dir_all(&cache).map_err(|e| e.to_string())?;
    let apk = cache.join(APK);
    if !already_fetched(&apk, &found.release) {
        nodes::fetch_app(&found.directory, &found.release, &apk, &user_agent).await?;
    }
    crate::platform::plugin(&app, "installUpdateFile", serde_json::json!({ "path": apk.to_string_lossy() })).await?;
    Ok(update)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn asks_for_the_phones_abis_in_androids_order() {
        let abis = |list: &[&str]| list.iter().map(|s| s.to_string()).collect::<Vec<_>>();
        assert_eq!(platforms_for(&abis(&["arm64-v8a", "armeabi-v7a", "armeabi"])), abis(&["android-arm64-v8a", "android-armeabi-v7a"]));
        assert_eq!(platforms_for(&abis(&["x86_64", "x86", "arm64-v8a"])), abis(&["android-x86_64", "android-arm64-v8a"]));
        assert!(platforms_for(&abis(&["x86", "mips"])).is_empty());
        assert!(platforms_for(&[]).is_empty());
    }

    #[test]
    fn the_built_in_directory_is_none_yet() {
        assert_eq!(BUILT_IN.trim(), "null");
    }

    #[test]
    fn the_site_is_kryo_to_or_a_debug_stand_in() {
        let s = site();
        assert!(s == nodes::SITE || cfg!(debug_assertions), "{s}");
        assert!(nodes::host_ok(&s));
    }

    #[test]
    fn a_kept_apk_is_reused_only_when_it_is_this_release() {
        let dir = std::env::temp_dir().join(format!("kryoto-mobile-nodes-test-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let apk = dir.join(APK);
        let body = b"an apk".to_vec();
        let release = |object: String, size: u64| nodes::AppRelease { version: "9.0.0".into(), pub_date: String::new(), notes: String::new(), object, size, signature: String::new() };
        let right = release(format!("app/{}", hex::encode(nodes::sha256(&body))), body.len() as u64);
        assert!(!already_fetched(&apk, &right), "no file yet");
        std::fs::write(&apk, &body).unwrap();
        assert!(already_fetched(&apk, &right));
        assert!(!already_fetched(&apk, &release(format!("app/{}", "ab".repeat(32)), body.len() as u64)), "another file");
        assert!(!already_fetched(&apk, &release(right.object.clone(), 5)), "another size");
        assert!(!already_fetched(&apk, &release(format!("packs/{}", hex::encode(nodes::sha256(&body))), body.len() as u64)), "not an app key");
        std::fs::write(&apk, b"an apl").unwrap();
        assert!(!already_fetched(&apk, &right), "damaged");
        let _ = std::fs::remove_dir_all(&dir);
    }
}
