use chrono::{LocalResult, NaiveDateTime, TimeZone};
use chrono_tz::Tz;
use libloading::Library;
use serde_json::{json, Value as V};
use sha2::{Digest, Sha256};
use std::{
    ffi::{c_char, c_void, CStr, CString},
    fs,
    io::{Read, Write},
    path::{Path, PathBuf},
    sync::Mutex,
};
pub type Res<T> = Result<T, Box<dyn std::error::Error>>;
static COMPUTE: Mutex<()> = Mutex::new(());
static WRITE: Mutex<()> = Mutex::new(());
pub fn models() -> V {
    let m: V = serde_json::from_str(include_str!("../../models.json")).unwrap();
    if cfg!(target_os = "android") {
        json!([m["as"], m["aw"]])
    } else {
        json!([m["ds"], m["dw"]])
    }
}
pub fn id(s: &str) -> Res<&str> {
    if s.is_empty() || s.len() > 64 || !s.bytes().all(|x| x.is_ascii_alphanumeric() || x == b'-') {
        Err("Invalid ID".into())
    } else {
        Ok(s)
    }
}
fn checked(path: &Path, spec: &V) -> Res<()> {
    let mut f = fs::File::open(path)?;
    if f.metadata()?.len() != spec["size"].as_u64().unwrap() {
        return Err("Unexpected file size.".into());
    }
    let mut hash = Sha256::new();
    let mut buf = vec![0; 1024 * 1024];
    loop {
        let n = f.read(&mut buf)?;
        if n == 0 {
            break;
        }
        hash.update(&buf[..n]);
    }
    if format!("{:x}", hash.finalize()) != spec["sha"] {
        return Err("Checksum mismatch. Remove the partial file and try again.".into());
    }
    Ok(())
}
pub fn resolve(local: &str, zone: &str) -> Res<V> {
    let dt = NaiveDateTime::parse_from_str(local, "%Y-%m-%dT%H:%M")?;
    let tz = zone.parse::<Tz>()?;
    Ok(match tz.from_local_datetime(&dt) {
        LocalResult::Single(t) => json!([t.timestamp_millis()]),
        LocalResult::None => json!([]),
        LocalResult::Ambiguous(a, b) => json!([a.timestamp_millis(), b.timestamp_millis()]),
    })
}
fn windows(pcm: &[f32]) -> Vec<(usize, usize)> {
    const STEP: usize = 320;
    let power: Vec<f32> = pcm
        .chunks(STEP)
        .map(|c| (c.iter().map(|v| v * v).sum::<f32>() / c.len() as f32).sqrt())
        .collect();
    if power.is_empty() {
        return vec![];
    }
    let mut sorted = power.clone();
    sorted.sort_by(f32::total_cmp);
    let threshold = (sorted[sorted.len() / 8] * 2.4)
        .clamp(0.00065, 0.006)
        .min(sorted[sorted.len() * 9 / 10] * 0.5)
        .max(0.00045);
    let mut spans: Vec<(usize, usize)> = vec![];
    for (i, x) in power.iter().enumerate() {
        if *x < threshold {
            continue;
        }
        let start = i.saturating_sub(18);
        let end = (i + 21).min(power.len());
        if let Some(last) = spans.last_mut() {
            if start <= last.1 + 24 {
                last.1 = end;
                continue;
            }
        }
        spans.push((start, end))
    }
    let mut chunks = vec![];
    for (mut i, end) in spans {
        while end - i > 1500 {
            let stop = (i + 1150..i + 1499)
                .min_by(|a, b| power[*a].total_cmp(&power[*b]))
                .unwrap();
            chunks.push((i * STEP, stop * STEP));
            i = if power[stop] > threshold {
                stop - 15
            } else {
                stop
            };
        }
        chunks.push((i * STEP, (end * STEP).min(pcm.len())))
    }
    chunks
}
unsafe extern "C" fn emit(out: *mut c_void, offset: i32, text: *const c_char) {
    if text.is_null() {
        return;
    }
    let rows = &mut *(out as *mut Vec<(i32, String)>);
    rows.push((
        offset,
        CStr::from_ptr(text).to_string_lossy().trim().to_string(),
    ))
}
struct Engine {
    lib: Library,
    ctx: *mut c_void,
}
impl Engine {
    unsafe fn open(bin: &Path, file: &Path, spec: &V, speech: bool) -> Res<Self> {
        checked(file, spec)?;
        let name = if speech { "speech" } else { "writer" };
        let lib = Library::new(bin.join(libloading::library_filename(name)))?;
        let load = lib.get::<unsafe extern "C" fn(*const c_char) -> *mut c_void>(b"load")?;
        let ctx = load(CString::new(file.to_str().ok_or("Invalid folder")?)?.as_ptr());
        if ctx.is_null() {
            return Err("Could not load model. Check available memory.".into());
        }
        Ok(Self { lib, ctx })
    }
    unsafe fn listen(&self, path: &Path, checkpoint: &Path) -> Res<V> {
        let run = self.lib.get::<unsafe extern "C" fn(
            *mut c_void,
            *const f32,
            i32,
            *mut c_void,
            unsafe extern "C" fn(*mut c_void, i32, *const c_char),
        ) -> i32>(b"run")?;
        let mut all: Vec<V> = vec![];
        let mut file = fs::File::open(path)?;
        let mut offset = 0;
        loop {
            let mut data = vec![];
            Read::take(&mut file, 32000 * 120).read_to_end(&mut data)?;
            if data.is_empty() {
                break;
            }
            let pcm: Vec<_> = data
                .chunks_exact(2)
                .map(|p| i16::from_le_bytes([p[0], p[1]]) as f32 / 32768.)
                .collect();
            let mut previous_end = 0;
            for (a, b) in windows(&pcm) {
                let mut result: Vec<(i32, String)> = vec![];
                if run(
                    self.ctx,
                    pcm[a..b].as_ptr(),
                    (b - a) as i32,
                    &mut result as *mut _ as _,
                    emit,
                ) != 0
                {
                    return Err("Speech recognition stopped. Retry from saved audio.".into());
                }
                for (j, (ms, mut line)) in result.into_iter().enumerate() {
                    if j == 0 && a < previous_end {
                        if let Some(last) = all.last() {
                            let prev = last["text"].as_str().unwrap_or("");
                            let words: Vec<_> = line.split_whitespace().collect();
                            for count in (1..=words.len().min(9)).rev() {
                                if prev
                                    .split_whitespace()
                                    .collect::<Vec<_>>()
                                    .ends_with(&words[..count])
                                {
                                    line = words[count..].join(" ");
                                    break;
                                }
                            }
                        }
                    }
                    if !line.is_empty() {
                        all.push(json!({"ms":offset+a/16+ms.max(0) as usize,"text":line}))
                    }
                }
                previous_end = b;
                atomic(checkpoint, &serde_json::to_vec(&all)?)?;
            }
            offset += pcm.len() / 16;
        }
        Ok(json!(all))
    }
    unsafe fn ask(&self, prompt: &str) -> Res<V> {
        let run = self
            .lib
            .get::<unsafe extern "C" fn(*mut c_void, *const c_char, *mut u8, i32) -> i32>(b"run")?;
        let mut out = vec![0u8; 32768];
        let n = run(
            self.ctx,
            CString::new(prompt)?.as_ptr(),
            out.as_mut_ptr(),
            out.len() as i32,
        );
        if n <= 0 {
            return Err("The notes model could not finish this section.".into());
        }
        let s = std::str::from_utf8(&out[..n as usize])?;
        let start = s
            .find('{')
            .ok_or("No structured result. Retry formatting.")?;
        let end = s.rfind('}').ok_or("Incomplete result.")?;
        Ok(serde_json::from_str(
            s.get(start..=end).ok_or("Invalid model response")?,
        )?)
    }
}
impl Drop for Engine {
    fn drop(&mut self) {
        unsafe {
            if let Ok(release) = self
                .lib
                .get::<unsafe extern "C" fn(*mut c_void)>(b"release")
            {
                release(self.ctx)
            }
        }
    }
}
pub fn atomic(path: &Path, data: &[u8]) -> Res<()> {
    let _lock = WRITE.lock().unwrap();
    let tmp = path.with_extension("tmp");
    let mut f = fs::File::create(&tmp)?;
    f.write_all(data)?;
    f.sync_all()?;
    drop(f);
    fs::rename(tmp, path)?;
    Ok(())
}
fn safe_edit(a: &str, b: &str) -> bool {
    let words = |x: &str| {
        x.split(|c: char| !c.is_alphanumeric())
            .filter(|w| !w.is_empty())
            .map(str::to_lowercase)
            .collect::<Vec<_>>()
    };
    !a.is_empty() && words(a) == words(b)
}
fn validate(lines: &[V], plan: V) -> V {
    let mut out = json!({"title":plan["title"].as_str().unwrap_or(""),"summary":plan["summary"].as_str().unwrap_or(""),"experiment":plan["experiment"].as_str().unwrap_or("")});
    for key in ["decisions", "tasks", "questions", "later", "actions"] {
        let items: Vec<_> = plan[key]
            .as_array()
            .into_iter()
            .flatten()
            .filter_map(|item| {
                let i = item["id"].as_u64()? as usize;
                let quote = item["quote"].as_str()?.trim();
                let text = lines.get(i)?["text"].as_str()?;
                if quote.len() < 3 || !text.contains(quote) {
                    return None;
                }
                Some(json!({"id":i,"quote":quote,"text":quote}))
            })
            .collect();
        out[key] = json!(items)
    }
    out
}
fn write_notes(engine: &Engine, lines: &[V], meeting: bool) -> Res<V> {
    let mut result = vec![];
    let mut start = 0;
    while start < lines.len() {
        let mut end = start;
        let mut chars = 0;
        while end < lines.len() && chars < 1850 {
            chars += lines[end]["text"].as_str().unwrap_or("").chars().count() + 20;
            end += 1
        }
        let chunk = &lines[start..end];
        let input = chunk
            .iter()
            .enumerate()
            .map(|(i, x)| {
                format!(
                    "{}: {}",
                    i,
                    x["text"].as_str().unwrap_or("").replace("<|", "< |")
                )
            })
            .collect::<Vec<_>>()
            .join("\n");
        let edits=unsafe{engine.ask(&format!(r#"Fix punctuation only in quoted speech. Preserve language and all words, names, numbers and negatives. Return {{"edits":[{{"id":0,"original":"exact full line","replacement":"punctuated line"}}]}}. Skip unchanged lines.
{input}"#))}.unwrap_or(V::Null);
        let mode = if meeting {
            "Lead with what changed in this meeting. Include only actual decisions and explicit commitments. No experiment."
        } else {
            "Explain this idea in one or two sentences. Separate later ideas. Suggest one small experiment only when a first step is missing."
        };
        let plan = unsafe {
            engine.ask(&format!(r#"{mode} Use the original language. No filler. Respect uncertainty, negations and corrections. No inferred owners or dates. Use exact full source quotes with numeric line IDs for tasks, decisions, later ideas, open questions and possible personal reminder actions. Use empty arrays if absent. Output {{"title":"","summary":"","experiment":"","decisions":[],"tasks":[{{"id":0,"quote":"exact words"}}],"questions":[],"later":[],"actions":[]}}.
{input}"#))
        }?;
        let mut out = validate(chunk, plan);
        out["start"] = json!(start);
        for (i, line) in chunk.iter().enumerate() {
            let text = line["text"].as_str().unwrap_or("").trim();
            let lower = text.to_lowercase().replace('’', "'");
            if ["i'll ", "i will ", "i promise to "]
                .iter()
                .any(|s| lower.starts_with(s))
                && ![" maybe ", " not ", " might ", "?", " if "]
                    .iter()
                    .any(|s| lower.contains(s))
            {
                for k in ["decisions", "tasks"] {
                    out[k].as_array_mut().unwrap().retain(|x| x["id"] != i)
                }
                out["tasks"]
                    .as_array_mut()
                    .unwrap()
                    .push(json!({"id":i,"text":text,"quote":text}));
            }
        }
        if !meeting {
            out["decisions"] = json!([])
        }
        if meeting || !out["tasks"].as_array().unwrap().is_empty() {
            out["experiment"] = json!("")
        }
        let mut applied = vec![];
        for e in edits["edits"].as_array().into_iter().flatten() {
            if let (Some(i), Some(a), Some(b)) = (
                e["id"].as_u64(),
                e["original"].as_str(),
                e["replacement"].as_str(),
            ) {
                if chunk
                    .get(i as usize)
                    .is_some_and(|v| v["text"] == a && v["typed"] != true)
                    && safe_edit(a, b)
                    && a != b
                {
                    applied.push(json!({"id":i,"text":b}))
                }
            }
        }
        out["edits"] = json!(applied);
        result.push(out);
        start = end;
    }
    Ok(json!(result))
}
pub fn call(root: &Path, bin: &Path, q: &V) -> Res<V> {
    let cmd = q["cmd"].as_str().unwrap_or("");
    let key = id(q["id"].as_str().unwrap_or("main"))?;
    let pcm = root.join(format!("{key}.pcm"));
    let checkpoint = root.join(format!("{key}.raw"));
    let index = if cmd == "write" || q["index"] == 1 {
        1
    } else {
        0
    };
    let models = models();
    let spec = &models[index];
    let path = root.join(spec["name"].as_str().unwrap());
    let partial = path.with_extension("part");
    let state = root.join("notes.json");
    match cmd {
        "read" => {
            if state.exists() {
                Ok(serde_json::from_slice(&fs::read(state)?)?)
            } else {
                Ok(V::Null)
            }
        }
        "save" => {
            atomic(&state, &serde_json::to_vec(&q["state"])?)?;
            Ok(json!(true))
        }
        "status" => {
            let mut list = models.clone();
            for item in list.as_array_mut().unwrap() {
                let f = root.join(item["name"].as_str().unwrap());
                item["ready"] = json!(f
                    .metadata()
                    .is_ok_and(|m| m.len() == item["size"].as_u64().unwrap()));
                item["bytes"] = json!(f
                    .with_extension("part")
                    .metadata()
                    .map(|m| m.len())
                    .unwrap_or(0));
            }
            Ok(list)
        }
        "resolve" => resolve(
            q["local"].as_str().unwrap_or(""),
            q["zone"].as_str().unwrap_or(""),
        ),
        "verify" => {
            checked(&partial, spec)?;
            fs::rename(partial, path)?;
            Ok(json!(true))
        }
        "clear" => {
            for f in [partial, path] {
                if f.exists() {
                    fs::remove_file(f)?
                }
            }
            Ok(json!(true))
        }
        "size" => Ok(json!(pcm.metadata().map(|x| x.len()).unwrap_or(0))),
        "remove" => {
            if pcm.exists() {
                fs::remove_file(pcm)?
            }
            if checkpoint.exists() {
                fs::remove_file(checkpoint)?
            }
            Ok(json!(true))
        }
        "recover" => Ok(serde_json::from_slice(&fs::read(checkpoint)?)?),
        "listen" | "write" => {
            let _lock = COMPUTE.lock().map_err(|_| "Restart to resume processing")?;
            let engine = unsafe { Engine::open(bin, &path, spec, cmd == "listen")? };
            if cmd == "listen" {
                unsafe { engine.listen(&pcm, &checkpoint) }
            } else {
                write_notes(
                    &engine,
                    q["lines"].as_array().ok_or("Missing text")?,
                    q["mode"] == "meeting",
                )
            }
        }
        _ => Err("Unknown command".into()),
    }
}
pub fn answer(root: PathBuf, bin: PathBuf, request: String) -> String {
    let value = serde_json::from_str(&request)
        .map_err(Into::into)
        .and_then(|q| call(&root, &bin, &q));
    match value {
        Ok(x) => json!({"value":x}),
        Err(e) => json!({"error":e.to_string()}),
    }
    .to_string()
}
#[cfg(target_os = "android")]
#[no_mangle]
pub extern "system" fn Java_app_offscript_Main_engine(
    mut env: jni::JNIEnv,
    _: jni::objects::JObject,
    root: jni::objects::JString,
    bin: jni::objects::JString,
    req: jni::objects::JString,
) -> jni::sys::jstring {
    let a: String = env.get_string(&root).unwrap().into();
    let b: String = env.get_string(&bin).unwrap().into();
    let c: String = env.get_string(&req).unwrap().into();
    env.new_string(answer(a.into(), b.into(), c))
        .unwrap()
        .into_raw()
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn evidence() {
        let p = validate(
            &[json!({"text":"Priya will check."})],
            json!({"tasks":[{"id":0,"quote":"Priya will check."},{"id":0,"quote":"Priya will ship."}]}),
        );
        assert_eq!(p["tasks"].as_array().unwrap().len(), 1);
        assert!(!safe_edit("do not send 15", "do send 50"));
        assert!(safe_edit("send 15", "Send 15."))
    }
    #[test]
    fn dates() {
        for (s, n) in [
            ("2026-11-01T01:30", 2),
            ("2026-03-08T02:30", 0),
            ("2026-11-02T01:30", 1),
        ] {
            assert_eq!(
                resolve(s, "America/New_York")
                    .unwrap()
                    .as_array()
                    .unwrap()
                    .len(),
                n
            )
        }
    }
    #[test]
    fn silence() {
        let mut x = vec![0.; 16000 * 65];
        assert!(windows(&x).is_empty());
        x[32000..16000 * 61].fill(0.1);
        let w = windows(&x);
        assert_eq!(w.len(), 3);
        assert!(w[0].0 > 0 && w.iter().all(|(a, b)| b - a <= 480000))
    }
    #[test]
    #[ignore]
    fn inference() {
        let p = PathBuf::from(std::env::var("FIXTURES").unwrap());
        let m: V = serde_json::from_str(include_str!("../../models.json")).unwrap();
        for (s, key) in [(false, "aw"), (true, "as")] {
            let spec = &m[key];
            let engine = unsafe {
                Engine::open(&p, &p.join(spec["name"].as_str().unwrap()), spec, s).unwrap()
            };
            if s {
                let transcript = unsafe {
                    engine
                        .listen(&p.join("test.pcm"), &p.join("test.raw"))
                        .unwrap()
                };
                println!("{transcript}");
                assert!(!transcript.as_array().unwrap().is_empty())
            } else {
                let plan = write_notes(
                    &engine,
                    &[
                        json!({"text":"I want to track books I lend to friends."}),
                        json!({"text":"I'll sketch the checkout screen tomorrow at 2 PM."}),
                    ],
                    false,
                )
                .unwrap();
                println!("{plan}");
                assert_eq!(plan[0]["tasks"][0]["id"], 1);
                assert!(!plan[0]["summary"].as_str().unwrap().is_empty())
            }
        }
    }
}
