#![cfg_attr(target_os = "windows", windows_subsystem = "windows")]
use offscript::{call, id, models, Res};
use serde_json::{json, Value as V};
use std::{
    fs,
    io::{Read, Write},
    path::{Path, PathBuf},
    process::Command,
    thread,
    time::Duration,
};
use tiny_http::{Header, Request, Response, Server};
fn launch(url: &str) {
    #[cfg(target_os = "windows")]
    for base in ["ProgramFiles(x86)", "ProgramFiles", "LOCALAPPDATA"] {
        if let Some(p) = std::env::var_os(base) {
            let path = PathBuf::from(p).join("Microsoft/Edge/Application/msedge.exe");
            if path.exists()
                && Command::new(path)
                    .arg(format!("--app={url}"))
                    .spawn()
                    .is_ok()
            {
                return;
            }
        }
    }
    let mut c = if cfg!(windows) {
        let mut c = Command::new("rundll32.exe");
        c.arg("url.dll,FileProtocolHandler");
        c
    } else if cfg!(target_os = "macos") {
        Command::new("open")
    } else {
        Command::new("xdg-open")
    };
    let _ = c.arg(url).spawn();
}
fn handle(root: &Path, bin: &Path, q: V, body: &[u8]) -> Res<V> {
    let cmd = q["cmd"].as_str().unwrap_or("");
    let i = if q["index"] == 1 { 1 } else { 0 };
    let path = root
        .join(models()[i]["name"].as_str().unwrap())
        .with_extension("part");
    match cmd {
        "append" => {
            let key = id(q["id"].as_str().unwrap_or(""))?;
            fs::OpenOptions::new()
                .append(true)
                .create(true)
                .open(root.join(format!("{key}.pcm")))?
                .write_all(body)?;
            Ok(json!(true))
        }
        "download" => {
            if path.metadata().map(|m| m.len()).unwrap_or(0) < models()[i]["size"].as_u64().unwrap()
                && !Command::new("curl")
                    .args([
                        "-fsSL", "--proto", "=https", "--retry", "2", "-C", "-", "-o",
                    ])
                    .arg(&path)
                    .arg(models()[i]["url"].as_str().unwrap())
                    .status()?
                    .success()
            {
                return Err("Download interrupted. Resume when connected.".into());
            }
            call(root, bin, &json!({"cmd":"verify","index":i}))
        }
        "import" => {
            let offset = q["offset"].as_u64().unwrap_or(0);
            if offset == 0 {
                fs::File::create(&path)?;
            }
            if path.metadata()?.len() != offset {
                return Err("Import interrupted".into());
            }
            fs::OpenOptions::new()
                .append(true)
                .open(path)?
                .write_all(body)?;
            Ok(json!(true))
        }
        "free" => Ok(json!(fs2::available_space(root)?)),
        "quit" => std::process::exit(0),
        _ => call(root, bin, &q),
    }
}
fn serve(mut req: Request, root: &Path, bin: &Path, origin: &str, token: &str) {
    let url = req.url().to_owned();
    let headers = |r: &str| {
        req.headers()
            .iter()
            .find(|v| v.field.as_str().as_str().eq_ignore_ascii_case(r))
            .map(|v| v.value.as_str().to_owned())
            .unwrap_or_default()
    };
    if format!("http://{}", headers("host")) != origin
        || (!headers("origin").is_empty() && headers("origin") != origin)
    {
        let _ = req.respond(Response::empty(403));
        return;
    }
    let send = |req: Request, data: Vec<u8>, mime: &str| {
        let _=req.respond(Response::from_data(data).with_header(Header::from_bytes("Content-Type",mime).unwrap()).with_header(Header::from_bytes("Cache-Control","no-store").unwrap()).with_header(Header::from_bytes("Content-Security-Policy","default-src 'self'; media-src blob:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'").unwrap()));
    };
    macro_rules! asset {
        ($f:literal,$mime:literal) => {
            if url == concat!("/", $f) {
                return send(
                    req,
                    include_bytes!(concat!("../../web/", $f)).to_vec(),
                    $mime,
                );
            }
        };
    }
    if url == "/" {
        return send(
            req,
            include_str!("../../web/index.html")
 .replace(r#"<link rel="stylesheet" href="style.css">"#,concat!("<style>",include_str!("../../web/style.css"),"</style>"))
 .replace(r#"<script src="icons.js"></script><script src="cities.js"></script><script src="art.js"></script><script src="time.js"></script><script src="markdown.js"></script><script src="app.js"></script>"#,r#"<script src="bundle.js"></script>"#).into_bytes(),
            "text/html; charset=utf-8",
        );
    }
    asset!("style.css", "text/css");
    asset!("appearance.js", "application/javascript");
    asset!("icon.png", "image/png");
    asset!("dm-sans.woff2", "font/woff2");
    asset!("newsreader.woff2", "font/woff2");
    if url == "/bundle.js" {
        return send(
            req,
            concat!(
                "'use strict';\n",
                include_str!("../../web/icons.js"),
                ";\n",
                include_str!("../../web/cities.js"),
                ";\n",
                include_str!("../../web/art.js"),
                ";\n",
                include_str!("../../web/time.js"),
                ";\n",
                include_str!("../../web/markdown.js"),
                ";\n",
                include_str!("../../web/app.js")
            )
            .as_bytes()
            .to_vec(),
            "application/javascript; charset=utf-8",
        );
    }
    if headers("x-offscript") != token || req.method().as_str() != "POST" {
        let _ = req.respond(Response::empty(403));
        return;
    }
    if let Some(key) = url.strip_prefix("/pcm/").and_then(|s| id(s).ok()) {
        return send(
            req,
            fs::read(root.join(format!("{key}.pcm"))).unwrap_or_default(),
            "application/octet-stream",
        );
    }
    let meta = headers("x-meta");
    let mut body = vec![];
    let _ = req
        .as_reader()
        .take(32 * 1024 * 1024)
        .read_to_end(&mut body);
    let result = serde_json::from_slice(if meta.is_empty() {
        &body
    } else {
        meta.as_bytes()
    })
    .map_err(Into::into)
    .and_then(|q| handle(root, bin, q, &body));
    let data = match result {
        Ok(value) => json!({"value":value}),
        Err(e) => json!({"error":e.to_string()}),
    };
    send(req, data.to_string().into_bytes(), "application/json")
}
fn notify(title: &str, url: &str) {
    if cfg!(windows) {
        let _=Command::new("powershell.exe").env("NOTE_TITLE",title).env("NOTE_LINK",url).args(["-NoProfile","-NonInteractive","-WindowStyle","Hidden","-Command",r#"Add-Type -AssemblyName System.Windows.Forms; $n=New-Object System.Windows.Forms.NotifyIcon; $n.Icon=[System.Drawing.SystemIcons]::Information; $n.Visible=$true; $n.add_BalloonTipClicked({Start-Process $env:NOTE_LINK}); $n.ShowBalloonTip(15000,'Off Script',$env:NOTE_TITLE,1); for($i=0;$i -lt 160;$i++){[System.Windows.Forms.Application]::DoEvents();Start-Sleep -Milliseconds 100}; $n.Dispose()"#]).status();
    } else if cfg!(target_os = "macos") {
        let _ = Command::new("osascript")
            .args([
                "-e",
                "on run argv",
                "-e",
                "display notification (item 1 of argv) with title \"Off Script\"",
                "-e",
                "end run",
                "--",
                title,
            ])
            .status();
    } else {
        if let Ok(r) = Command::new("notify-send")
            .args(["--action=open=Open note", "--", "Off Script", title])
            .output()
        {
            if r.stdout.starts_with(b"open") {
                launch(url)
            }
        }
    }
}
fn main() -> Res<()> {
    let base = std::env::var_os("LOCALAPPDATA")
        .or_else(|| std::env::var_os("HOME"))
        .ok_or("No user folder")?;
    let root = PathBuf::from(base).join(".offscript");
    fs::create_dir_all(&root)?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        fs::set_permissions(&root, fs::Permissions::from_mode(0o700))?;
    }
    let bin = std::env::current_exe()?.parent().unwrap().to_owned();
    let server = match Server::http("127.0.0.1:39764") {
        Ok(s) => s,
        Err(_) => {
            if let Ok(url) = fs::read_to_string(root.join("session")) {
                if url.starts_with("http://127.0.0.1:39764/#") {
                    launch(&url)
                }
            }
            return Ok(());
        }
    };
    let origin = "http://127.0.0.1:39764";
    let mut t = [0u8; 24];
    getrandom::getrandom(&mut t).unwrap();
    let token = t.iter().map(|x| format!("{:02x}", x)).collect::<String>();
    let url = format!("{origin}/#{token}");
    fs::write(root.join("session"), &url)?;
    if std::env::var_os("OFFSCRIPT_HEADLESS").is_none() {
        launch(&url)
    }
    let alarms = root.join("notes.json");
    thread::spawn(move || {
        let mut seen = std::collections::HashSet::new();
        loop {
            thread::sleep(Duration::from_secs(5));
            if let Ok(bytes) = fs::read(&alarms) {
                if let Ok(state) = serde_json::from_slice::<V>(&bytes) {
                    for a in state["alerts"].as_array().into_iter().flatten() {
                        let Some(due) = a["due"].as_i64() else {
                            continue;
                        };
                        if a["status"] == "saved"
                            && due <= chrono::Utc::now().timestamp_millis()
                            && seen.insert((a["id"].to_string(), due))
                        {
                            let title = a["title"].as_str().unwrap_or("Reminder").to_owned();
                            let link = format!("{}:{}", url, a["note"].as_str().unwrap_or(""));
                            thread::spawn(move || notify(&title, &link));
                        }
                    }
                }
            }
        }
    });
    for req in server.incoming_requests() {
        let (root, bin, token) = (root.clone(), bin.clone(), token.clone());
        thread::spawn(move || serve(req, &root, &bin, origin, &token));
    }
    Ok(())
}
