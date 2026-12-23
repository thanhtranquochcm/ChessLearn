use std::{env, fs, path::PathBuf, process::Command};

fn main() {
    for path in [
        "../catalog.mts",
        "../../lib",
        "../../src/features/opening-practice",
        "../../package-lock.json",
    ] {
        println!("cargo:rerun-if-changed={path}");
    }
    let result = Command::new("node")
        .current_dir("..")
        .args(["../node_modules/tsx/dist/cli.mjs", "catalog.mts"])
        .output()
        .expect("Install Node and run npm ci at the repository root");
    assert!(
        result.status.success(),
        "Catalog generation failed: {}",
        String::from_utf8_lossy(&result.stderr)
    );
    fs::write(
        PathBuf::from(env::var_os("OUT_DIR").unwrap()).join("catalog.json"),
        result.stdout,
    )
    .unwrap();
}
