// The release list only says what exists. What to trust comes from the publisher's pinned
// key: never take a command, address, file name or key from the downloaded data.
use base64::{engine::general_purpose::STANDARD, Engine};
use ed25519_dalek::{Signature, VerifyingKey};
use serde_json::Value;
use sha2::{Digest, Sha256};
use std::{
    fs::{self, File, OpenOptions},
    io::{Read, Write},
    os::windows::fs::OpenOptionsExt,
    path::{Path, PathBuf},
    sync::atomic::{AtomicBool, Ordering},
    time::Duration,
};
use tauri::Url;
use ureq::tls::{RootCerts, TlsConfig, TlsProvider};

pub type Result<T> = std::result::Result<T, &'static str>;

pub const TARGET: &str = "win-x64.exe";
const APP: &str = "app.olivepace.desktop";
const REPO: &str = "zaitounish/OlivePace";
const MAX_SIZE: u64 = 512 * 1024 * 1024;
const HOSTS: [&str; 5] = [
    "api.github.com",
    "github.com",
    "release-assets.githubusercontent.com",
    "objects.githubusercontent.com",
    "github-releases.githubusercontent.com",
];
// An Ed25519 public key in its DER wrapping is these bytes and then the key.
const SPKI: [u8; 12] = [48, 42, 48, 5, 6, 3, 43, 101, 112, 3, 33, 0];
const SHARE_READ: u32 = 1;

pub type Version = (u32, u32, u32);

#[derive(Clone, Debug, PartialEq)]
pub struct Release {
    pub version: String,
    pub prerelease: bool,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Asset {
    pub size: u64,
    pub sha256: String,
}

pub fn parse(version: &str) -> Option<Version> {
    let mut parts = version.split('.').map(|part| {
        let plain = (1..=8).contains(&part.len())
            && part.bytes().all(|b| b.is_ascii_digit())
            && (part == "0" || !part.starts_with('0'));
        plain.then(|| part.parse::<u32>().ok()).flatten()
    });
    let version = (parts.next()??, parts.next()??, parts.next()??);
    parts.next().is_none().then_some(version)
}

pub fn publisher(file: &str) -> Result<VerifyingKey> {
    const BAD: &str = "Invalid publisher key";
    let value: Value = serde_json::from_str(file).map_err(|_| BAD)?;
    let der = STANDARD
        .decode(value["spki"].as_str().ok_or(BAD)?)
        .map_err(|_| BAD)?;
    let key = der.strip_prefix(&SPKI).ok_or(BAD)?;
    VerifyingKey::from_bytes(key.try_into().map_err(|_| BAD)?).map_err(|_| BAD)
}

fn choose(list: &Value, current: &str, previews: bool) -> Result<Option<Release>> {
    let list = list.as_array().ok_or("Invalid release list")?;
    let mut newest = parse(current).ok_or("Invalid version")?;
    let mut found = None;
    for item in list {
        let (Some(false), Some(prerelease), Some(tag)) = (
            item["draft"].as_bool(),
            item["prerelease"].as_bool(),
            item["tag_name"].as_str(),
        ) else {
            continue;
        };
        let Some(name) = tag.strip_prefix('v') else {
            continue;
        };
        if let Some(version) = parse(name).filter(|v| *v > newest && (previews || !prerelease)) {
            newest = version;
            found = Some(Release {
                version: name.into(),
                prerelease,
            });
        }
    }
    Ok(found)
}

fn verify_manifest(envelope: &Value, key: &VerifyingKey, release: &Release) -> Result<Asset> {
    const BAD: &str = "Invalid release manifest";
    let text = |name: &str, limit: usize| {
        let value = envelope[name].as_str().filter(|text| text.len() <= limit);
        STANDARD.decode(value.ok_or(BAD)?).map_err(|_| BAD)
    };
    let data = text("payload", 16384)?;
    let signature = Signature::from_slice(&text("signature", 128)?).map_err(|_| BAD)?;
    key.verify_strict(&data, &signature)
        .map_err(|_| "Untrusted update")?;
    let manifest: Value = serde_json::from_slice(&data).map_err(|_| BAD)?;
    let asset = &manifest["packages"][TARGET];
    let size = asset["size"]
        .as_u64()
        .filter(|size| (1..=MAX_SIZE).contains(size));
    let sha256 = asset["sha256"].as_str().filter(|hash| {
        hash.len() == 64
            && hash
                .bytes()
                .all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b))
    });
    match (size, sha256) {
        (Some(size), Some(sha256))
            if manifest["app"] == APP
                && manifest["version"] == release.version.as_str()
                && manifest["prerelease"] == release.prerelease =>
        {
            Ok(Asset {
                size,
                sha256: sha256.into(),
            })
        }
        _ => Err("Mismatched release"),
    }
}

fn allowed(url: &Url) -> bool {
    url.scheme() == "https"
        && url.host_str().is_some_and(|host| HOSTS.contains(&host))
        && url.port().is_none()
        && url.username().is_empty()
        && url.password().is_none()
}

fn stopped(stop: &AtomicBool) -> Result<()> {
    if stop.load(Ordering::SeqCst) {
        return Err("Stopped");
    }
    Ok(())
}

// Redirects are followed by hand, so that every step is checked.
fn open(address: &str, limit: u64, time: Duration, stop: &AtomicBool) -> Result<impl Read> {
    let tls = TlsConfig::builder()
        .provider(TlsProvider::NativeTls)
        .root_certs(RootCerts::PlatformVerifier)
        .build();
    let agent: ureq::Agent = ureq::Agent::config_builder()
        .tls_config(tls)
        .https_only(true)
        .http_status_as_error(false)
        .max_redirects(0)
        .user_agent("OlivePace-Desktop")
        .accept_encoding("identity")
        .timeout_connect(Some(Duration::from_secs(30)))
        .timeout_recv_response(Some(Duration::from_secs(30)))
        .timeout_global(Some(time))
        .build()
        .into();
    let mut url = Url::parse(address).map_err(|_| "Invalid update origin")?;
    for _ in 0..5 {
        stopped(stop)?;
        if !allowed(&url) {
            return Err("Invalid update origin");
        }
        let response = agent
            .get(url.as_str())
            .call()
            .map_err(|_| "Update unavailable")?;
        let header = |name: &str| response.headers().get(name).and_then(|v| v.to_str().ok());
        match response.status().as_u16() {
            200 => {
                let length = header("content-length").and_then(|text| text.parse::<u64>().ok());
                if length.is_some_and(|length| length > limit) {
                    return Err("Large response");
                }
                return Ok(response.into_body().into_reader());
            }
            301 | 302 | 303 | 307 | 308 => {
                let next = header("location").ok_or("Update unavailable")?;
                url = url.join(next).map_err(|_| "Invalid update origin")?;
            }
            _ => return Err("Update unavailable"),
        }
    }
    Err("Too many redirects")
}

fn copy(mut from: impl Read, to: &mut impl Write, limit: u64, stop: &AtomicBool) -> Result<()> {
    let mut part = vec![0; 64 * 1024];
    let mut received = 0;
    loop {
        stopped(stop)?;
        let count = from.read(&mut part).map_err(|_| "Update interrupted")?;
        if count == 0 {
            return Ok(());
        }
        received += count as u64;
        if received > limit {
            return Err("Large response");
        }
        to.write_all(&part[..count])
            .map_err(|_| "Cannot save update")?;
    }
}

fn metadata(address: &str, limit: u64, stop: &AtomicBool) -> Result<Value> {
    let mut data = Vec::new();
    let from = open(address, limit, Duration::from_secs(30), stop)?;
    copy(from, &mut data, limit, stop)?;
    serde_json::from_slice(&data).map_err(|_| "Invalid response")
}

fn base(release: &Release) -> String {
    format!(
        "https://github.com/{REPO}/releases/download/v{}/",
        release.version
    )
}

pub fn discover(
    current: &str,
    previews: bool,
    key: &VerifyingKey,
    stop: &AtomicBool,
) -> Result<Option<(Release, Asset)>> {
    let list = metadata(
        &format!("https://api.github.com/repos/{REPO}/releases?per_page=20"),
        2 * 1024 * 1024,
        stop,
    )?;
    let Some(release) = choose(&list, current, previews)? else {
        return Ok(None);
    };
    let envelope = metadata(&(base(&release) + "olivepace-update.json"), 24 * 1024, stop)?;
    let asset = verify_manifest(&envelope, key, &release)?;
    Ok(Some((release, asset)))
}

// While the returned file stays open, nothing can change or replace it.
pub fn verify_package(file: &Path, asset: &Asset) -> Result<File> {
    const BAD: &str = "Invalid update";
    let about = fs::symlink_metadata(file).map_err(|_| BAD)?;
    if !about.is_file() || about.len() != asset.size {
        return Err(BAD);
    }
    let mut held = OpenOptions::new()
        .read(true)
        .share_mode(SHARE_READ)
        .open(file)
        .map_err(|_| BAD)?;
    let mut digest = Sha256::new();
    let mut part = vec![0; 64 * 1024];
    loop {
        let count = held.read(&mut part).map_err(|_| BAD)?;
        if count == 0 {
            break;
        }
        digest.update(&part[..count]);
    }
    let hash: String = digest
        .finalize()
        .iter()
        .map(|byte| format!("{byte:02x}"))
        .collect();
    if hash != asset.sha256 {
        return Err(BAD);
    }
    Ok(held)
}

fn name(version: &str) -> String {
    format!("OlivePace-{version}-{TARGET}")
}

pub fn stage(
    folder: &Path,
    release: &Release,
    asset: &Asset,
    stop: &AtomicBool,
) -> Result<PathBuf> {
    let file = folder.join(name(&release.version));
    fs::create_dir_all(folder).map_err(|_| "Cannot save update")?;
    // A download from before is used only if it matches the signed digest.
    if verify_package(&file, asset).is_ok() {
        return Ok(file);
    }
    let temp = folder.join(format!("{}.partial", uuid::Uuid::new_v4()));
    let result = (|| {
        let from = open(
            &(base(release) + &name(&release.version)),
            asset.size,
            Duration::from_secs(45 * 60),
            stop,
        )?;
        let mut to = OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&temp)
            .map_err(|_| "Cannot save update")?;
        copy(from, &mut to, asset.size, stop)?;
        to.sync_all().map_err(|_| "Cannot save update")?;
        drop(to);
        drop(verify_package(&temp, asset)?);
        stopped(stop)?;
        fs::rename(&temp, &file).map_err(|_| "Cannot save update")?;
        Ok(file.clone())
    })();
    if result.is_err() {
        let _ = fs::remove_file(&temp);
    }
    result
}

// Packages this version no longer needs, and downloads that never finished.
pub fn tidy(folder: &Path, current: &str) {
    let Some(current) = parse(current) else {
        return;
    };
    for entry in fs::read_dir(folder).into_iter().flatten().flatten() {
        let file = entry.file_name();
        let Some(file) = file.to_str() else {
            continue;
        };
        let old = file
            .strip_prefix("OlivePace-")
            .and_then(|rest| rest.strip_suffix(TARGET)?.strip_suffix('-'))
            .and_then(parse)
            .is_some_and(|version| version <= current);
        if old || file.ends_with(".partial") {
            let _ = fs::remove_file(entry.path());
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use ed25519_dalek::{Signer, SigningKey};
    use serde_json::json;

    const KEY: &str = include_str!("../../desktop/electron/update-key.json");

    fn release() -> Release {
        Release {
            version: "0.2.4".into(),
            prerelease: true,
        }
    }

    fn manifest() -> Value {
        json!({ "app": APP, "version": "0.2.4", "prerelease": true,
            "packages": { TARGET: { "size": 9, "sha256": "a".repeat(64) } } })
    }

    fn signed(value: &Value, key: &SigningKey) -> Value {
        let data = serde_json::to_vec(value).unwrap();
        json!({ "payload": STANDARD.encode(&data),
            "signature": STANDARD.encode(key.sign(&data).to_bytes()) })
    }

    #[test]
    fn prefers_the_newest_release_and_never_goes_back() {
        let list = json!([
            { "tag_name": "v0.2.10", "draft": false, "prerelease": true },
            { "tag_name": "v0.3.0", "draft": true, "prerelease": false },
            { "tag_name": "v0.2.4", "draft": false, "prerelease": false },
            { "tag_name": "v0.2.5-rc.1", "draft": false, "prerelease": false },
            { "tag_name": "v9.9.9" }
        ]);
        let pick = |current, previews| {
            choose(&list, current, previews)
                .unwrap()
                .map(|found| found.version)
        };
        assert_eq!(pick("0.2.1", true).as_deref(), Some("0.2.10"));
        assert_eq!(pick("0.2.1", false).as_deref(), Some("0.2.4"));
        assert_eq!(pick("0.2.10", true), None);
        assert!(choose(&json!({}), "0.2.1", true).is_err());
        for bad in [
            "",
            ".2.3",
            "00.2.3",
            "1.2",
            "1.2.3.4",
            "1.2.3/evil",
            "9e9.1.1",
            "1.1.1\n",
            "+1.1.1",
        ] {
            assert_eq!(parse(bad), None, "{bad}");
        }
    }

    #[test]
    fn accepts_only_the_signed_release() {
        let key = SigningKey::from_bytes(&[7; 32]);
        let other = SigningKey::from_bytes(&[8; 32]);
        let public = key.verifying_key();
        let good = signed(&manifest(), &key);
        assert_eq!(verify_manifest(&good, &public, &release()).unwrap().size, 9);
        assert_eq!(
            verify_manifest(&signed(&manifest(), &other), &public, &release()),
            Err("Untrusted update")
        );
        let mut altered = good.clone();
        altered["payload"] = signed(&json!({ "app": APP }), &key)["payload"].clone();
        assert_eq!(
            verify_manifest(&altered, &public, &release()),
            Err("Untrusted update")
        );
        for (path, value) in [
            ("/app", json!("other")),
            ("/version", json!("0.2.5")),
            ("/prerelease", json!(false)),
            ("/packages/win-x64.exe/size", json!(0)),
            ("/packages/win-x64.exe/size", json!(MAX_SIZE + 1)),
            ("/packages/win-x64.exe/size", json!("9")),
            ("/packages/win-x64.exe/sha256", json!("A".repeat(64))),
            ("/packages", json!({})),
        ] {
            let mut wrong = manifest();
            *wrong.pointer_mut(path).unwrap() = value;
            assert_eq!(
                verify_manifest(&signed(&wrong, &key), &public, &release()),
                Err("Mismatched release"),
                "{path}"
            );
        }
        assert!(verify_manifest(&json!({}), &public, &release()).is_err());
    }

    #[test]
    fn stays_on_the_approved_hosts() {
        let check = |text| allowed(&Url::parse(text).unwrap());
        assert!(check("https://github.com/a"));
        for bad in [
            "http://github.com/a",
            "https://github.com.evil.test/a",
            "https://github.com:8443/a",
            "https://user@github.com/a",
            "https://example.com/a",
            "file:///c:/a",
        ] {
            assert!(!check(bad), "{bad}");
        }
    }

    #[test]
    fn rejects_a_changed_package_and_holds_a_good_one() {
        let folder = std::env::temp_dir().join(format!("olivepace-{}", uuid::Uuid::new_v4()));
        fs::create_dir_all(&folder).unwrap();
        let file = folder.join("OlivePace-0.2.4-win-x64.exe");
        fs::write(&file, b"hello").unwrap();
        let asset = Asset {
            size: 5,
            sha256: "2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824".into(),
        };
        let held = verify_package(&file, &asset).unwrap();
        assert!(fs::write(&file, b"other").is_err());
        drop(held);
        fs::write(&file, b"other").unwrap();
        assert!(verify_package(&file, &asset).is_err());
        fs::write(folder.join("x.partial"), b"").unwrap();
        tidy(&folder, "0.2.3");
        assert!(file.exists());
        assert!(!folder.join("x.partial").exists());
        tidy(&folder, "0.2.4");
        assert!(!file.exists());
        fs::remove_dir_all(folder).unwrap();
    }

    #[test]
    fn starts_a_package_while_it_is_held() {
        let file = std::env::temp_dir().join(format!("olivepace-{}.exe", uuid::Uuid::new_v4()));
        let system = std::env::var("SystemRoot").unwrap();
        fs::copy(format!("{system}\\System32\\whoami.exe"), &file).unwrap();
        let data = fs::read(&file).unwrap();
        let asset = Asset {
            size: data.len() as u64,
            sha256: Sha256::digest(&data)
                .iter()
                .map(|byte| format!("{byte:02x}"))
                .collect(),
        };
        let held = verify_package(&file, &asset).unwrap();
        let run = std::process::Command::new(&file).output().unwrap();
        assert!(run.status.success());
        drop(held);
        fs::remove_file(file).unwrap();
    }

    #[test]
    fn stops_at_the_limit_or_when_asked() {
        let go = AtomicBool::new(false);
        assert!(copy(&[0u8; 9][..], &mut Vec::new(), 9, &go).is_ok());
        assert!(copy(&[0u8; 10][..], &mut Vec::new(), 9, &go).is_err());
        assert!(copy(&[0u8; 9][..], &mut Vec::new(), 9, &AtomicBool::new(true)).is_err());
    }

    #[test]
    fn reads_the_pinned_key() {
        assert!(publisher(KEY).is_ok());
        assert!(publisher("{}").is_err());
    }

    // Uses the network: cargo test -- --ignored
    #[test]
    #[ignore]
    fn verifies_and_downloads_the_published_release() {
        let go = AtomicBool::new(false);
        let (release, asset) = discover("0.2.1", true, &publisher(KEY).unwrap(), &go)
            .unwrap()
            .unwrap();
        println!("{release:?} {asset:?}");
        let folder = std::env::temp_dir().join(format!("olivepace-{}", uuid::Uuid::new_v4()));
        let result = stage(&folder, &release, &asset, &go);
        let _ = fs::remove_dir_all(folder);
        result.unwrap();
    }
}
