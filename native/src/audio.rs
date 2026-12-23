#[cfg(windows)]
#[link(name = "winmm")]
unsafe extern "system" {
    fn PlaySoundW(sound: *const u8, module: usize, flags: u32) -> i32;
}

pub fn feedback(san: &str) {
    let hz = match san.chars().last() {
        Some('#') => 880.,
        Some('+') => 640.,
        _ if san.contains('x') => 210.,
        _ => 340.,
    };
    std::thread::spawn(move || {
        let mut wav=b"RIFF\x24\x04\0\0WAVEfmt \x10\0\0\0\x01\0\x01\0\x80\x3e\0\0\x80\x3e\0\0\x01\0\x08\0data\0\x04\0\0".to_vec();
        for i in 0..1024 {
            let x = i as f32 / 1024.;
            wav.push(
                (128. + (x * 0.064 * hz * std::f32::consts::TAU).sin() * (1. - x).powi(4) * 47.)
                    as u8,
            )
        }
        // SND_MEMORY | SND_NODEFAULT, synchronous on this thread so the buffer stays alive.
        #[cfg(windows)]
        unsafe {
            PlaySoundW(wav.as_ptr(), 0, 6);
        }
    });
}
