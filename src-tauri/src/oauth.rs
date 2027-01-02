use crate::{dashboard, HostResult};
use std::{
    collections::HashMap,
    io::{BufRead, BufReader, Read, Write},
    net::{TcpListener, TcpStream},
    sync::Mutex,
    thread,
    time::{Duration, Instant},
};
use tauri::{Url, WebviewWindow};
use uuid::Uuid;

const TIMEOUT: Duration = Duration::from_secs(180);
struct Pending {
    project: String,
    callback: String,
    listener: TcpListener,
    started: Instant,
}

static PENDING: Mutex<Option<Pending>> = Mutex::new(None);

// A sign-in has been prepared and its listener is open.
pub fn waiting() -> bool {
    PENDING.lock().is_ok_and(|pending| pending.is_some())
}

fn valid_project(project: &str) -> bool {
    let Some(id) = project
        .strip_prefix("https://")
        .and_then(|s| s.strip_suffix(".supabase.co"))
    else {
        return false;
    };
    id.len() == 20
        && id
            .bytes()
            .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit())
}

#[tauri::command]
pub fn prepare_oauth(window: WebviewWindow, project: String) -> HostResult<String> {
    dashboard(&window)?;
    if !valid_project(&project) {
        return Err("Invalid Supabase project");
    }
    let listener = TcpListener::bind("127.0.0.1:0").map_err(|_| "No loopback port")?;
    listener
        .set_nonblocking(true)
        .map_err(|_| "Cannot configure callback")?;
    let address = listener.local_addr().map_err(|_| "No loopback port")?;
    let callback = format!("http://{address}/auth/callback/{}", Uuid::new_v4().simple());
    let started = Instant::now();
    *PENDING.lock().map_err(|_| "Sign-in busy")? = Some(Pending {
        project,
        callback: callback.clone(),
        listener,
        started,
    });
    thread::spawn(move || {
        thread::sleep(TIMEOUT);
        if let Ok(mut pending) = PENDING.lock() {
            if pending.as_ref().is_some_and(|p| p.started == started) {
                *pending = None;
            }
        }
    });
    Ok(callback)
}

fn valid_authorization(url: &Url, project: &str, callback: &str) -> bool {
    let params: HashMap<_, _> = url.query_pairs().into_owned().collect();
    url.origin().ascii_serialization() == project
        && url.username().is_empty()
        && url.password().is_none()
        && url.path() == "/auth/v1/authorize"
        && url.fragment().is_none()
        && params.len() == 4
        && url.query_pairs().count() == 4
        && params.get("provider").is_some_and(|v| v == "google")
        && params.get("redirect_to").is_some_and(|v| v == callback)
        && params
            .get("code_challenge_method")
            .is_some_and(|v| v.eq_ignore_ascii_case("s256"))
        && params.get("code_challenge").is_some_and(|v| {
            v.len() == 43
                && v.bytes()
                    .all(|c| c.is_ascii_alphanumeric() || c == b'-' || c == b'_')
        })
}

fn receive(stream: &mut TcpStream, pending: &Pending) -> Option<String> {
    stream.set_read_timeout(Some(Duration::from_secs(2))).ok()?;
    let mut reader = BufReader::new(stream.take(8192));
    let mut request = String::new();
    reader.read_line(&mut request).ok()?;
    let path = request
        .strip_prefix("GET ")?
        .split_ascii_whitespace()
        .next()?;
    let address = pending.listener.local_addr().ok()?;
    let mut host = false;
    loop {
        let mut header = String::new();
        if reader.read_line(&mut header).ok()? == 0 {
            return None;
        }
        if header == "\r\n" {
            break;
        }
        if header
            .trim()
            .eq_ignore_ascii_case(&format!("host: {address}"))
        {
            host = true;
        }
    }
    let url = Url::parse(&format!("http://{address}{path}")).ok()?;
    if !host
        || !path.starts_with('/')
        || url.fragment().is_some()
        || url.as_str().split('?').next()? != pending.callback
    {
        return None;
    }
    let code = url
        .query_pairs()
        .find(|(key, _)| key == "code")?
        .1
        .into_owned();
    if !(8..=1024).contains(&code.len())
        || !code
            .bytes()
            .all(|c| c.is_ascii_alphanumeric() || c == b'-' || c == b'_')
    {
        return None;
    }
    Some(code)
}

fn exchange(url: String, pending: Pending) -> HostResult<String> {
    let parsed = Url::parse(&url).map_err(|_| "Invalid authorization URL")?;
    if !valid_authorization(&parsed, &pending.project, &pending.callback)
        || pending.started.elapsed() >= TIMEOUT
    {
        return Err("Invalid authorization request");
    }
    open::that(parsed.as_str()).map_err(|_| "Browser unavailable")?;
    while pending.started.elapsed() < TIMEOUT {
        match pending.listener.accept() {
            Ok((mut stream, address)) if address.ip().is_loopback() => {
                if let Some(code) = receive(&mut stream, &pending) {
                    let _ = stream.write_all(b"HTTP/1.1 200 OK\r\nContent-Type: text/plain; charset=utf-8\r\nCache-Control: no-store\r\nReferrer-Policy: no-referrer\r\nConnection: close\r\n\r\nReturn to OlivePace to finish signing in.");
                    return Ok(code);
                }
                let _ = stream.write_all(b"HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n");
            }
            Err(error) if error.kind() == std::io::ErrorKind::WouldBlock => {
                thread::sleep(Duration::from_millis(75))
            }
            _ => return Err("Callback failed"),
        }
    }
    Err("Authorization expired")
}

#[tauri::command]
pub async fn authorize(window: WebviewWindow, url: String) -> HostResult<String> {
    dashboard(&window)?;
    let pending = PENDING
        .lock()
        .map_err(|_| "Sign-in busy")?
        .take()
        .ok_or("No pending sign-in")?;
    tauri::async_runtime::spawn_blocking(move || exchange(url, pending))
        .await
        .map_err(|_| "Sign-in interrupted")?
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_accept_the_current_pkce_callback() {
        let project = "https://aaaaaaaaaaaaaaaaaaaa.supabase.co";
        assert!(valid_project(project));
        assert!(!valid_project("https://example.invalid"));
        let callback = "http://127.0.0.1:51111/auth/callback/nonce";
        let mut url = Url::parse(&format!("{project}/auth/v1/authorize")).unwrap();
        url.query_pairs_mut()
            .append_pair("provider", "google")
            .append_pair("redirect_to", callback)
            .append_pair("code_challenge", &"a".repeat(43))
            .append_pair("code_challenge_method", "s256");
        assert!(valid_authorization(&url, project, callback));
        assert!(!valid_authorization(
            &url,
            project,
            "http://127.0.0.1:51112"
        ));
        url.query_pairs_mut().append_pair("provider", "google");
        assert!(!valid_authorization(&url, project, callback));
    }
}
