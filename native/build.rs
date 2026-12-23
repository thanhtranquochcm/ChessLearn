fn main() {
    println!("cargo:rerun-if-changed=tempo.rc");
    println!("cargo:rerun-if-changed=../desktop/assets/tempo.ico");
    if std::env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("windows") {
        let version = format!("TEMPO_VERSION=\"{}\"", env!("CARGO_PKG_VERSION"));
        let numbers = format!(
            "TEMPO_NUMBERS={},{},{},0",
            env!("CARGO_PKG_VERSION_MAJOR"),
            env!("CARGO_PKG_VERSION_MINOR"),
            env!("CARGO_PKG_VERSION_PATCH")
        );
        embed_resource::compile("tempo.rc", &[version.as_str(), numbers.as_str()])
            .manifest_required()
            .expect("Windows application resources");
    }
}
