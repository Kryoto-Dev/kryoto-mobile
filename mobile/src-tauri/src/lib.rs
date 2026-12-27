//! Kryoto Mobile's native side: `net_request`, `net_upload` (a file to the
//! storage address kryo.to hands out), `nodes_update` (the app's update from
//! the Kryoto Nodes when GitHub does not answer) and the opener.
//!
//! Why the web layer does not just `fetch`: kryo.to's account routes
//! (`/api/account/*`, `/api/desktop/*`, `/api/auth/*`) allow cross-origin calls
//! only from chat.kryo.to, and the PC's LAN server speaks plain HTTP, which a
//! webview on an https origin may not call. Requests made here have neither
//! limit, so they are held to an allowlist instead.

use serde::{Deserialize, Serialize};
use std::time::Duration;
use url::{Host, Url};
// The same file as kryoto-minecraft-launcher's; Mobile uses only its update half.
#[allow(dead_code)]
mod nodes;
mod platform;
mod update_nodes;

#[derive(Deserialize)]
pub struct NetRequest {
    url: String,
    method: String,
    #[serde(default)]
    headers: Vec<(String, String)>,
    body: Option<String>,
    #[serde(default, rename = "timeoutMs")]
    timeout_ms: Option<u64>,
}

#[derive(Serialize)]
pub struct NetResponse {
    status: u16,
    body: String,
}

/// A debug build's stand-in for kryo.to (a local site, for testing the app end
/// to end), from `KRYO_DEV_API` at build time. Never in a release build.
#[cfg(debug_assertions)]
const DEV_API: Option<&str> = option_env!("KRYO_DEV_API");

/// Kryoto Mobile Preview (built with KRYOTO_CHANNEL=preview; kryo.to docs/preview.md)
/// talks to the Kryoto Preview instead of kryo.to.
const SITE_HOST: &str = match option_env!("KRYOTO_CHANNEL") {
    Some(c) if same(c, "preview") => "preview.kryo.to",
    _ => "kryo.to",
};

const fn same(a: &str, b: &str) -> bool {
    let (a, b) = (a.as_bytes(), b.as_bytes());
    if a.len() != b.len() {
        return false;
    }
    let mut i = 0;
    while i < a.len() {
        if a[i] != b[i] {
            return false;
        }
        i += 1;
    }
    true
}

/// kryo.to over https, or a PC's Kryoto server on a private IPv4 address.
fn allowed(url: &Url) -> bool {
    let plain = url.username().is_empty() && url.password().is_none();
    #[cfg(debug_assertions)]
    if let Some(dev) = DEV_API.and_then(|d| Url::parse(d).ok()) {
        if plain && url.origin() == dev.origin() {
            return true;
        }
    }
    match url.scheme() {
        "https" => plain && url.host_str() == Some(SITE_HOST) && url.port().is_none(),
        "http" => {
            plain
                && matches!(url.host(), Some(Host::Ipv4(ip)) if ip.is_private())
                && url.path().starts_with("/v1/")
        }
        _ => false,
    }
}

#[tauri::command]
async fn net_request(req: NetRequest) -> Result<NetResponse, String> {
    let url = Url::parse(&req.url)
        .ok()
        .filter(allowed)
        .ok_or("Blocked address.")?;
    let host = url.host_str().unwrap_or_default().to_string();
    let method = match req.method.to_ascii_uppercase().as_str() {
        "GET" => reqwest::Method::GET,
        "POST" => reqwest::Method::POST,
        "PUT" => reqwest::Method::PUT,
        "PATCH" => reqwest::Method::PATCH,
        "DELETE" => reqwest::Method::DELETE,
        _ => return Err("Blocked address.".into()),
    };
    let client = reqwest::Client::builder()
        .timeout(Duration::from_millis(
            req.timeout_ms.unwrap_or(15_000).clamp(500, 30_000),
        ))
        .redirect(reqwest::redirect::Policy::none())
        .build()
        .map_err(|e| e.to_string())?;
    let mut request = client.request(method, url);
    for (name, value) in &req.headers {
        request = request.header(name.as_str(), value.as_str());
    }
    if let Some(body) = req.body {
        request = request.body(body);
    }
    let response = request.send().await.map_err(|e| unreachable(&host, &e))?;
    let status = response.status().as_u16();
    let body = response.text().await.map_err(|e| e.to_string())?;
    Ok(NetResponse { status, body })
}

/// The most one upload carries: a profile picture or banner (kryo.to
/// /api/account/media), a donation screenshot, or a Preview report's file.
const UPLOAD_MAX: usize = 12 * 1024 * 1024;

/// The presigned storage address kryo.to hands out for an upload: https on
/// Backblaze B2, with no credentials, no port and a real path.
fn upload_allowed(url: &Url) -> bool {
    url.scheme() == "https"
        && url.username().is_empty()
        && url.password().is_none()
        && url.port().is_none()
        && url
            .host_str()
            .is_some_and(|h| h.ends_with(".backblazeb2.com"))
        && url.path().len() > 1
}

/// Something to send, and no more than `UPLOAD_MAX`.
fn upload_size_ok(len: usize) -> bool {
    len > 0 && len <= UPLOAD_MAX
}

/// A file to the upload address kryo.to handed out for it (a presigned PUT on
/// the storage bucket: /api/account/media, /api/preview/reports/attachments).
/// Only there, only a PUT, never a redirect, at most 12 MB.
#[tauri::command]
async fn net_upload(url: String, content_type: String, body: Vec<u8>) -> Result<u16, String> {
    let url = Url::parse(&url)
        .ok()
        .filter(upload_allowed)
        .ok_or("Blocked address.")?;
    if !upload_size_ok(body.len()) {
        return Err("Files from the phone go up to 12 MB.".into());
    }
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(120))
        .redirect(reqwest::redirect::Policy::none())
        .build()
        .map_err(|e| e.to_string())?;
    let res = client
        .put(url)
        .header("content-type", content_type)
        .body(body)
        .send()
        .await
        .map_err(|_| "The upload did not go through. Check your connection.".to_string())?;
    Ok(res.status().as_u16())
}

/// A failed request in words a player can act on, not the HTTP library's.
fn unreachable(host: &str, e: &reqwest::Error) -> String {
    let pc = is_pc(host);
    if e.is_timeout() {
        if pc {
            format!("{host} did not answer in time. Check Kryoto Desktop is open and this phone is on the same Wi-Fi.")
        } else {
            format!("{host} did not answer in time. Check your connection.")
        }
    } else if e.is_connect() {
        if pc {
            format!("Could not reach {host}. Check Kryoto Desktop is open, Phone is on in its Settings, and this phone is on the same Wi-Fi.")
        } else {
            format!("Could not reach {host}. Check your connection.")
        }
    } else {
        format!("Could not reach {host}.")
    }
}

/// A PC on this network (an IPv4 address) rather than kryo.to.
fn is_pc(host: &str) -> bool {
    host.parse::<std::net::Ipv4Addr>().is_ok()
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default().plugin(tauri_plugin_opener::init());
    #[cfg(target_os = "android")]
    let builder = builder.plugin(platform::init());
    #[cfg(any(target_os = "android", target_os = "ios"))]
    let builder = builder.plugin(tauri_plugin_barcode_scanner::init());
    builder
        .invoke_handler(tauri::generate_handler![
            net_request,
            net_upload,
            platform::mobile_action,
            update_nodes::nodes_update
        ])
        .run(tauri::generate_context!())
        .expect("error while running Kryoto Mobile");
}

#[cfg(test)]
mod tests {
    use super::*;

    fn ok(url: &str) -> bool {
        Url::parse(url).is_ok_and(|u| allowed(&u))
    }

    #[test]
    fn kryo_to_over_https_only() {
        assert!(ok("https://kryo.to/api/auth/me"));
        assert!(!ok("https://kryo.to.evil.com/api/auth/me"));
        assert!(!ok("https://evil.com@kryo.to/x"));
        assert!(!ok("https://chat.kryo.to/x"));
        assert!(!ok("http://kryo.to/api/auth/me"));
    }

    #[test]
    fn the_pc_only_on_a_private_address_under_v1() {
        assert!(ok("http://192.168.1.5:47821/v1/snapshot"));
        assert!(ok("http://10.0.0.2:47822/v1/play"));
        assert!(ok("http://172.16.4.4/v1/stop"));
        assert!(!ok("http://8.8.8.8/v1/x"));
        assert!(!ok("http://172.32.0.1/v1/x"));
        assert!(!ok("http://127.0.0.1:47821/v1/x"));
        assert!(!ok("http://192.168.1.5/other"));
        assert!(!ok("http://192.168.1.5/v1/../other"));
        assert!(!ok("https://192.168.1.5/v1/snapshot"));
        assert!(!ok("http://localhost/v1/x"));
    }

    #[test]
    fn uploads_only_to_backblaze_over_https() {
        let up = |u: &str| Url::parse(u).is_ok_and(|u| upload_allowed(&u));
        assert!(up(
            "https://s3.us-west-004.backblazeb2.com/bucket/key?X-Amz-Signature=x"
        ));
        assert!(!up("http://s3.us-west-004.backblazeb2.com/bucket/key"));
        assert!(!up("https://backblazeb2.com.evil.com/x"));
        assert!(!up("https://evil.com@s3.us-west-004.backblazeb2.com/x"));
        assert!(!up("https://user:pw@s3.us-west-004.backblazeb2.com/x"));
        assert!(!up("https://s3.us-west-004.backblazeb2.com:8443/x"));
        assert!(!up("https://kryo.to/x"));
        assert!(!up("https://s3.us-west-004.backblazeb2.com/"));
    }

    #[test]
    fn uploads_stop_at_twelve_megabytes() {
        assert!(!upload_size_ok(0));
        assert!(upload_size_ok(1));
        assert!(upload_size_ok(12 * 1024 * 1024));
        assert!(!upload_size_ok(12 * 1024 * 1024 + 1));
    }
}
