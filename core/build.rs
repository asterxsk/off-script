use std::{env, fs, path::PathBuf, process::Command};

fn main() {
    if env::var("CARGO_CFG_TARGET_OS").unwrap() != "windows" {
        return;
    }
    println!("cargo:rerun-if-changed=../branding/off-script.ico");
    let dir = PathBuf::from(env::var_os("OUT_DIR").unwrap());
    let ico = fs::canonicalize("../branding/off-script.ico").unwrap();
    let rc = dir.join("icon.rc");
    let res = dir.join("icon.o");
    fs::write(
        &rc,
        format!(
            "1 ICON \"{}\"\n",
            ico.display().to_string().replace('\\', "/")
        ),
    )
    .unwrap();
    let tool = env::var("WINDRES").unwrap_or_else(|_| "x86_64-w64-mingw32-windres".into());
    let ok = Command::new(tool)
        .args(["-O", "coff", "-i"])
        .arg(&rc)
        .arg("-o")
        .arg(&res)
        .status()
        .unwrap();
    assert!(ok.success(), "Failed to compile the Windows icon resource");
    println!("cargo:rustc-link-arg-bin=offscript={}", res.display());
}
