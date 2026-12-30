//! Mouth movement from the microphone. Only a loudness (0..1) and a tone leave this module: samples
//! are measured in memory and dropped, never stored, recognized or sent anywhere. Off by default.

use std::sync::atomic::{AtomicBool, AtomicU64, AtomicU8, Ordering};
use std::sync::Mutex;

use tauri::{AppHandle, Emitter};

const RATE: u32 = 16_000;
/// One loudness reading per 25 ms.
const BLOCK: usize = RATE as usize / 40;
/// The mouth opens only after this many loud blocks in a row: a key click is over by then.
const OPEN_BLOCKS: u8 = 2;

static ENABLED: AtomicBool = AtomicBool::new(false);
static SENSITIVITY: AtomicU8 = AtomicU8::new(50);
/// See `Strictness::of`.
static MOODS: AtomicU8 = AtomicU8::new(1);
/// Bumped on every off/on switch so an old capture thread always ends.
static GENERATION: AtomicU64 = AtomicU64::new(0);
/// Chosen endpoint id; empty = the Windows default.
static CHOSEN: Mutex<String> = Mutex::new(String::new());

#[derive(Default, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MicList {
    pub mics: Vec<Mic>,
    pub default_id: String,
}

#[derive(serde::Serialize)]
pub struct Mic {
    pub id: String,
    pub name: String,
}

/// Microphones connected right now, virtual ones included.
pub fn list_mics() -> MicList {
    #[cfg(windows)]
    {
        capture::list().unwrap_or_default()
    }
    #[cfg(not(windows))]
    {
        MicList::default()
    }
}

#[derive(Clone, Copy, serde::Serialize)]
struct VoiceEvent {
    level: f32,
    /// false: no microphone, or Windows blocks access to it.
    ok: bool,
    tone: Tone,
}

/// How the voice sounds compared with the same person talking normally.
#[derive(Clone, Copy, Debug, Default, PartialEq, serde::Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Tone {
    #[default]
    Normal,
    /// Loud and much higher than usual.
    Scream,
    /// Much louder, at the usual pitch.
    Shout,
}

fn emit(app: &AppHandle, level: f32, ok: bool, tone: Tone) {
    let ev = VoiceEvent { level, ok, tone };
    let _ = app.emit("kuro-voice", ev);
    if let Ok(raw) = serde_json::to_string(&ev) {
        crate::obs::broadcast_raw("voice", &raw);
    }
}

pub fn sync(app: &AppHandle, enabled: bool, sensitivity: u8, moods: u8, mic: &str) {
    if let Ok(mut chosen) = CHOSEN.lock() {
        if *chosen != mic {
            // The capture thread notices within `RECHECK` and reopens.
            *chosen = mic.to_string();
        }
    }
    SENSITIVITY.store(sensitivity.min(100), Ordering::Relaxed);
    MOODS.store(moods, Ordering::Relaxed);
    if ENABLED.swap(enabled, Ordering::SeqCst) == enabled {
        return;
    }
    let generation = GENERATION.fetch_add(1, Ordering::SeqCst) + 1;
    if !enabled {
        emit(app, 0.0, true, Tone::Normal);
        return;
    }
    #[cfg(windows)]
    {
        let app = app.clone();
        let _ = std::thread::Builder::new()
            .name("voice-level".into())
            .spawn(move || capture::run(generation, &|level, ok, tone| emit(&app, level, ok, tone)));
    }
    #[cfg(not(windows))]
    {
        let _ = generation;
        emit(app, 0.0, false, Tone::Normal);
    }
}

fn alive(generation: u64) -> bool {
    GENERATION.load(Ordering::SeqCst) == generation
}

/// Some microphones fill only one channel, and opposite channels would cancel in an average.
fn strongest(frame: &[f32]) -> f32 {
    frame
        .iter()
        .fold(0.0, |a: f32, b| if b.abs() > a.abs() { *b } else { a })
}

/// Averages device samples (44.1/48/96 kHz) down to `RATE`.
#[derive(Default)]
struct Downsample {
    sum: f32,
    n: u32,
    phase: u32,
}

impl Downsample {
    fn push(&mut self, x: f32, rate: u32) -> Option<f32> {
        self.sum += x;
        self.n += 1;
        self.phase += RATE;
        if self.phase < rate {
            return None;
        }
        self.phase -= rate;
        let out = self.sum / self.n as f32;
        self.sum = 0.0;
        self.n = 0;
        Some(out)
    }
}

/// Turns samples into a mouth opening, ignoring steady room noise and short key clicks.
struct Meter {
    low: [f32; 2],
    high_in: f32,
    high_out: f32,
    sum: f32,
    count: usize,
    floor_db: f32,
    loud: u8,
    pitch: Pitch,
    /// This person's voice, learned while they talk: loudness of their louder words, usual pitch.
    usual_db: f32,
    usual_hz: f32,
    learned: u16,
    scream: u8,
    shout: u8,
    moods: u8,
    tone: Tone,
    #[cfg(test)]
    peak: f32,
    #[cfg(test)]
    max_db: f32,
}

impl Meter {
    fn new() -> Self {
        Self {
            low: [0.0; 2],
            high_in: 0.0,
            high_out: 0.0,
            sum: 0.0,
            count: 0,
            floor_db: -60.0,
            loud: 0,
            pitch: Pitch::default(),
            usual_db: -34.0,
            usual_hz: 170.0,
            learned: 0,
            scream: 0,
            shout: 0,
            moods: 1,
            tone: Tone::Normal,
            #[cfg(test)]
            peak: 0.0,
            #[cfg(test)]
            max_db: -100.0,
        }
    }

    /// Returns a level when a block is complete.
    fn push(&mut self, sample: f32, sensitivity: u8) -> Option<f32> {
        #[cfg(test)]
        {
            self.peak = self.peak.max(sample.abs());
        }
        // Keep roughly 100..900 Hz: the body of a voice, without desk rumble or click treble.
        let x = if sample.is_finite() { sample } else { 0.0 };
        self.high_out = 0.962 * (self.high_out + x - self.high_in);
        self.high_in = x;
        self.low[0] += 0.298 * (self.high_out - self.low[0]);
        self.low[1] += 0.298 * (self.low[0] - self.low[1]);
        self.pitch.push(self.low[1]);
        self.sum += self.low[1] * self.low[1];
        self.count += 1;
        if self.count < BLOCK {
            return None;
        }
        let db = 10.0 * (self.sum / BLOCK as f32).max(1e-10).log10();
        self.sum = 0.0;
        self.count = 0;
        #[cfg(test)]
        {
            self.max_db = self.max_db.max(db);
        }

        // Falls quickly to the quietest moment, creeps up slowly, never up into speech.
        self.floor_db = if db < self.floor_db {
            self.floor_db + (db - self.floor_db) * 0.25
        } else {
            self.floor_db + 0.04
        }
        .clamp(-75.0, -42.0);

        // 0 -> -32 dB (must speak up), 50 -> -44 dB, 100 -> -56 dB (whisper)
        let base = -32.0 - f32::from(sensitivity.min(100)) * 0.24;
        let gate = base.max(self.floor_db + 9.0);
        if db <= gate {
            self.loud = 0;
            self.scream = 0;
            self.shout = 0;
            self.tone = Tone::Normal;
            return Some(0.0);
        }
        self.loud = self.loud.saturating_add(1);
        if self.loud < OPEN_BLOCKS {
            return Some(0.0);
        }
        self.read_tone(db);
        Some(((db - gate) / 20.0).clamp(0.12, 1.0))
    }

    fn read_tone(&mut self, db: f32) {
        let hz = self.pitch.hz();
        let Some(strict) = Strictness::of(self.moods) else {
            self.tone = Tone::Normal;
            return;
        };
        // An untrained meter only trusts an obvious scream.
        let known = self.learned >= LEARN_BLOCKS;
        let high = hz.is_some_and(|hz| hz > (self.usual_hz * strict.pitch).max(strict.min_hz));
        let scream = high && db > self.usual_db + if known { strict.scream_db } else { 9.0 };
        // Shouting is a voice too: the breath of a cough or a bump on the desk has no pitch.
        let shout = self.learned >= SHOUT_BLOCKS
            && hz.is_some()
            && !high
            && db > self.usual_db + strict.shout_db;
        // Must last: a cough or one loud word is over before the count is reached.
        let count = |n: u8, hit: bool, need: u8| {
            if hit { n.saturating_add(1).min(need + 4) } else { n.saturating_sub(2) }
        };
        self.scream = count(self.scream, scream, strict.scream_blocks);
        self.shout = count(self.shout, shout, strict.shout_blocks);
        self.tone = if self.scream >= strict.scream_blocks {
            Tone::Scream
        } else if self.shout >= strict.shout_blocks {
            Tone::Shout
        } else {
            Tone::Normal
        };
        let Some(hz) = hz else { return };
        // Track how loud this person's louder words are (90% of speech stays below), so that
        // trailing syllables do not make ordinary talk look like shouting.
        // Bigger steps while the voice is still new.
        let fast = self.learned < SHOUT_BLOCKS && !scream && !shout;
        let step = if fast { 5.0 } else { 1.0 };
        self.usual_db += step * if db > self.usual_db { 0.09 } else { -0.01 };
        // Murmuring for an hour must not make a normal voice count as shouting.
        self.usual_db = self.usual_db.max(-40.0);
        if !scream {
            self.usual_hz += (hz.clamp(80.0, 300.0) - self.usual_hz) * 0.012;
            self.learned = self.learned.saturating_add(1);
        }
    }
}

/// How sure the meter must be before it reports a feeling. Blocks are 25 ms.
struct Strictness {
    pitch: f32,
    min_hz: f32,
    scream_db: f32,
    scream_blocks: u8,
    shout_db: f32,
    shout_blocks: u8,
}

impl Strictness {
    /// 0 = no feelings, 1 = only clear ones, 2 = quick to react.
    fn of(moods: u8) -> Option<Self> {
        match moods {
            0 => None,
            1 => Some(Self {
                pitch: 1.7,
                min_hz: 300.0,
                // Many mics are close to clipping already, so a scream is hardly louder than talk.
                scream_db: -1.0,
                scream_blocks: 12,
                shout_db: 6.0,
                shout_blocks: 24,
            }),
            _ => Some(Self {
                pitch: 1.6,
                min_hz: 280.0,
                scream_db: -2.0,
                scream_blocks: 7,
                shout_db: 4.5,
                shout_blocks: 14,
            }),
        }
    }
}

/// 1.5 s of voiced speech.
const LEARN_BLOCKS: u16 = 60;
/// 5 s: shouting is judged by loudness alone, so it needs a better idea of the usual one.
const SHOUT_BLOCKS: u16 = 200;
/// 40 ms window: two periods of the lowest voice.
const WINDOW: usize = RATE as usize / 25;

/// Fundamental frequency by autocorrelation of the last `WINDOW` filtered samples.
struct Pitch {
    ring: Vec<f32>,
    at: usize,
}

impl Default for Pitch {
    fn default() -> Self {
        Self {
            ring: vec![0.0; WINDOW],
            at: 0,
        }
    }
}

impl Pitch {
    fn push(&mut self, x: f32) {
        self.ring[self.at] = x;
        self.at = (self.at + 1) % WINDOW;
    }

    /// None when the sound has no clear pitch (breath, clicks, noise).
    fn hz(&self) -> Option<f32> {
        const MIN_LAG: usize = RATE as usize / 1100;
        const MAX_LAG: usize = RATE as usize / 80;
        let x: Vec<f32> = (0..WINDOW).map(|i| self.ring[(self.at + i) % WINDOW]).collect();
        let score = |lag: usize| {
            let (a, b) = (&x[..WINDOW - lag], &x[lag..]);
            let (mut ab, mut aa, mut bb) = (0.0f32, 1e-9f32, 1e-9f32);
            for (p, q) in a.iter().zip(b) {
                ab += p * q;
                aa += p * p;
                bb += q * q;
            }
            ab / (aa * bb).sqrt()
        };
        let scores: Vec<f32> = (0..=MAX_LAG).map(score).collect();
        // Every sound resembles itself a moment later; a pitch comes back after falling away.
        let dip = scores.iter().position(|s| *s < 0.3)?.max(MIN_LAG);
        let best = scores.get(dip..)?.iter().copied().fold(0.0, f32::max);
        if best < 0.55 {
            return None;
        }
        // The first peak close to the best one: later ones are its multiples.
        (dip..MAX_LAG)
            .find(|&i| {
                scores[i] >= best * 0.9 && scores[i] >= scores[i - 1] && scores[i] >= scores[i + 1]
            })
            .map(|i| RATE as f32 / i as f32)
    }
}

#[cfg(windows)]
mod capture {
    use super::*;
    use std::time::{Duration, Instant};
    use windows::core::{Result, HSTRING};
    use windows::Win32::Media::Audio::{
        eCapture, eConsole, IAudioCaptureClient, IAudioClient, IMMDevice, IMMDeviceEnumerator,
        MMDeviceEnumerator, AUDCLNT_BUFFERFLAGS_SILENT, AUDCLNT_SHAREMODE_SHARED,
        DEVICE_STATE_ACTIVE,
        WAVEFORMATEX,
    };
    use windows::Win32::System::Com::{
        CoCreateInstance, CoInitializeEx, CoTaskMemFree, CoUninitialize, CLSCTX_ALL,
        COINIT_MULTITHREADED, STGM_READ,
    };
    use windows::Win32::UI::Shell::PropertiesSystem::PROPERTYKEY;

    /// PKEY_Device_FriendlyName
    const FRIENDLY_NAME: PROPERTYKEY = PROPERTYKEY {
        fmtid: windows::core::GUID::from_u128(0xa45c254e_df1c_4efd_8020_67d146a850e0),
        pid: 14,
    };
    const RECHECK: Duration = Duration::from_millis(700);
    const RETRY: Duration = Duration::from_secs(2);

    pub fn run(generation: u64, on: &dyn Fn(f32, bool, Tone)) {
        if unsafe { CoInitializeEx(None, COINIT_MULTITHREADED) }.is_err() {
            on(0.0, false, Tone::Normal);
            return;
        }
        while alive(generation) {
            // Ends with an error when the mic is unplugged; Ok when the default mic changed.
            let failed = unsafe { listen(generation, &mut Meter::new(), on) }.is_err();
            if !alive(generation) {
                break;
            }
            on(0.0, !failed, Tone::Normal);
            if failed {
                std::thread::sleep(RETRY);
            }
        }
        unsafe { CoUninitialize() };
    }

    unsafe fn id_of(mic: &IMMDevice) -> Result<String> {
        let raw = mic.GetId()?;
        let id = raw.to_string().unwrap_or_default();
        CoTaskMemFree(Some(raw.0 as *const _));
        Ok(id)
    }

    /// The chosen mic while it is connected, otherwise the Windows default.
    unsafe fn current_mic(devices: &IMMDeviceEnumerator) -> Result<(IMMDevice, String)> {
        let chosen = CHOSEN.lock().map(|c| c.clone()).unwrap_or_default();
        if !chosen.is_empty() {
            if let Ok(mic) = devices.GetDevice(&HSTRING::from(chosen.as_str())) {
                if mic.GetState() == Ok(DEVICE_STATE_ACTIVE) {
                    return Ok((mic, chosen));
                }
            }
        }
        let mic = devices.GetDefaultAudioEndpoint(eCapture, eConsole)?;
        let id = id_of(&mic)?;
        Ok((mic, id))
    }

    pub fn list() -> Result<MicList> {
        // Own thread: the caller's COM mode is unknown.
        std::thread::spawn(|| unsafe {
            CoInitializeEx(None, COINIT_MULTITHREADED).ok()?;
            let list = read_list();
            CoUninitialize();
            list
        })
        .join()
        .unwrap_or_else(|_| Ok(MicList::default()))
    }

    unsafe fn read_list() -> Result<MicList> {
        let devices: IMMDeviceEnumerator = CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)?;
        let found = devices.EnumAudioEndpoints(eCapture, DEVICE_STATE_ACTIVE)?;
        let mut mics = Vec::new();
        for i in 0..found.GetCount()? {
            let Ok(mic) = found.Item(i) else { continue };
            let Ok(id) = id_of(&mic) else { continue };
            let name = mic
                .OpenPropertyStore(STGM_READ)
                .and_then(|p| p.GetValue(&FRIENDLY_NAME))
                .map(|v| v.to_string())
                .unwrap_or_default();
            mics.push(Mic { id, name });
        }
        let default_id = devices
            .GetDefaultAudioEndpoint(eCapture, eConsole)
            .and_then(|mic| id_of(&mic))
            .unwrap_or_default();
        Ok(MicList { mics, default_id })
    }

    pub unsafe fn listen(
        generation: u64,
        meter: &mut Meter,
        on: &dyn Fn(f32, bool, Tone),
    ) -> Result<()> {
        let devices: IMMDeviceEnumerator = CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)?;
        let (mic, id) = current_mic(&devices)?;
        let client: IAudioClient = mic.Activate(CLSCTX_ALL, None)?;
        // Read the device's own format: letting Windows fold a laptop mic array to mono can
        // come out silent.
        let raw = client.GetMixFormat()?;
        let format: WAVEFORMATEX = std::ptr::read_unaligned(raw);
        let ready = client.Initialize(AUDCLNT_SHAREMODE_SHARED, 0, 2_000_000, 0, raw, None);
        CoTaskMemFree(Some(raw as *const _));
        ready?;
        let (channels, rate) = (format.nChannels as usize, format.nSamplesPerSec);
        // The shared mix format is always 32-bit float in practice.
        if format.wBitsPerSample != 32 || channels == 0 || rate < RATE {
            return Err(windows::Win32::Foundation::E_NOTIMPL.into());
        }
        let reader: IAudioCaptureClient = client.GetService()?;
        client.Start()?;
        let result = pump(generation, &devices, &id, &reader, (channels, rate), meter, on);
        let _ = client.Stop();
        result
    }

    unsafe fn pump(
        generation: u64,
        devices: &IMMDeviceEnumerator,
        id: &str,
        reader: &IAudioCaptureClient,
        (channels, rate): (usize, u32),
        meter: &mut Meter,
        on: &dyn Fn(f32, bool, Tone),
    ) -> Result<()> {
        let mut down = Downsample::default();
        let mut speaking = false;
        let mut checked = Instant::now();
        on(0.0, true, Tone::Normal);
        while alive(generation) {
            std::thread::sleep(Duration::from_millis(15));
            let sensitivity = SENSITIVITY.load(Ordering::Relaxed);
            let mut latest = None;
            while reader.GetNextPacketSize()? > 0 {
                let mut data = std::ptr::null_mut();
                let mut frames = 0u32;
                let mut flags = 0u32;
                reader.GetBuffer(&mut data, &mut frames, &mut flags, None, None)?;
                let silent = data.is_null() || flags & AUDCLNT_BUFFERFLAGS_SILENT.0 as u32 != 0;
                meter.moods = MOODS.load(Ordering::Relaxed);
                for i in 0..frames as usize {
                    let x = if silent {
                        0.0
                    } else {
                        let frame =
                            std::slice::from_raw_parts((data as *const f32).add(i * channels), channels);
                        strongest(frame)
                    };
                    if let Some(level) = down.push(x, rate).and_then(|x| meter.push(x, sensitivity)) {
                        latest = Some(level);
                    }
                }
                reader.ReleaseBuffer(frames)?;
            }
            // Silence sends nothing, except one closing 0.
            if let Some(level) = latest {
                if (level > 0.0 || speaking) && alive(generation) {
                    on(level, true, meter.tone);
                }
                speaking = level > 0.0;
            }
            if checked.elapsed() >= RECHECK {
                checked = Instant::now();
                if current_mic(devices)?.1 != id {
                    return Ok(());
                }
            }
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn feed(m: &mut Meter, ms: usize, f: impl Fn(usize) -> f32) -> Vec<f32> {
        (0..RATE as usize * ms / 1000)
            .filter_map(|i| m.push(f(i), 50))
            .collect()
    }

    /// 180 Hz voice-like tone with harmonics.
    fn voice(amp: f32) -> impl Fn(usize) -> f32 {
        move |i| {
            let t = i as f32 / RATE as f32 * std::f32::consts::TAU * 180.0;
            amp * (t.sin() + 0.5 * (2.0 * t).sin() + 0.3 * (3.0 * t).sin())
        }
    }

    fn noise(i: usize) -> f32 {
        ((i as f32 * 12.9898).sin() * 43758.547).fract()
    }

    #[test]
    fn silence_keeps_mouth_closed() {
        assert!(feed(&mut Meter::new(), 1000, |_| 0.0).iter().all(|l| *l == 0.0));
    }

    #[test]
    fn speech_opens_and_louder_opens_wider() {
        let mut m = Meter::new();
        feed(&mut m, 500, |_| 0.0);
        let soft = *feed(&mut m, 300, voice(0.02)).last().unwrap();
        feed(&mut m, 300, |_| 0.0);
        let loud = *feed(&mut m, 300, voice(0.15)).last().unwrap();
        assert!(soft > 0.0, "soft {soft}");
        assert!(loud > soft, "loud {loud} soft {soft}");
        assert!(feed(&mut m, 200, |_| 0.0).last() == Some(&0.0));
    }

    #[test]
    fn device_rates_come_down_to_16k_and_channels_do_not_cancel() {
        for rate in [44_100u32, 48_000, 96_000] {
            let mut d = Downsample::default();
            let n = (0..rate).filter(|_| d.push(0.5, rate) == Some(0.5)).count();
            assert!((RATE as usize - 1..=RATE as usize).contains(&n), "{rate}: {n}");
        }
        assert_eq!(strongest(&[0.3, -0.3, 0.0, -0.4]), -0.4);
    }

    #[test]
    fn key_clicks_do_not_talk() {
        let mut m = Meter::new();
        feed(&mut m, 300, |_| 0.0);
        // 12 ms broadband click every 110 ms
        let out = feed(&mut m, 3000, |i| {
            let p = i % (RATE as usize * 110 / 1000);
            let len = RATE as usize * 12 / 1000;
            if p < len {
                0.5 * noise(i) * (1.0 - p as f32 / len as f32)
            } else {
                0.0
            }
        });
        let open = out.iter().filter(|l| **l > 0.0).count();
        assert!(open * 20 <= out.len(), "{open}/{}", out.len());
    }

    #[test]
    fn steady_fan_noise_is_learned() {
        let mut m = Meter::new();
        let out = feed(&mut m, 20_000, |i| 0.02 * noise(i));
        assert!(out[out.len() - 80..].iter().all(|l| *l == 0.0));
    }

    #[test]
    fn long_speech_never_gates_itself_out() {
        let mut m = Meter::new();
        let out = feed(&mut m, 60_000, voice(0.1));
        assert!(*out.last().unwrap() > 0.2, "{:?}", out.last());
    }

    /// Voice-like tone with a little vibrato at any pitch.
    fn sung(hz: f32, amp: f32) -> impl Fn(usize) -> f32 {
        move |i| {
            let t = i as f32 / RATE as f32;
            let p = std::f32::consts::TAU * hz * t + 0.3 * (t * 30.0).sin();
            amp * (p.sin() + 0.6 * (2.0 * p).sin() + 0.4 * (3.0 * p).sin())
        }
    }

    /// Talks in 200 ms syllables with short gaps.
    fn talk(m: &mut Meter, hz: f32, amp: f32, syllables: usize) -> Vec<Tone> {
        let mut seen = Vec::new();
        for n in 0..syllables {
            let hz = hz * (1.0 + 0.12 * (n as f32 * 1.7).sin());
            for _ in 0..8 {
                feed(m, 25, sung(hz, amp));
                seen.push(m.tone);
            }
            feed(m, 75, |_| 0.0);
        }
        seen
    }

    #[test]
    fn pitch_is_read_right() {
        for hz in [100.0, 180.0, 260.0, 440.0, 700.0] {
            let mut p = Pitch::default();
            (0..WINDOW * 2).for_each(|i| p.push(sung(hz, 0.1)(i)));
            let got = p.hz().unwrap();
            assert!((got / hz - 1.0).abs() < 0.08, "{hz} -> {got}");
        }
        // Loud hiss and breath are not a scream
        let (mut m, mut seed) = (Meter::new(), 1u32);
        let mut wrong = 0;
        for _ in 0..RATE * 4 {
            seed = seed.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
            m.push(0.6 * (seed as f32 / u32::MAX as f32 - 0.5), 50);
            wrong += u32::from(m.tone == Tone::Scream);
        }
        assert_eq!(wrong, 0);
    }

    #[test]
    fn tones_follow_each_persons_own_voice() {
        // low voice, high voice
        for hz in [120.0, 230.0] {
            let mut m = Meter::new();
            let calm = talk(&mut m, hz, 0.04, 40);
            assert!(calm.iter().all(|t| *t == Tone::Normal), "{hz} calm");
            let up = talk(&mut m, hz * 1.25, 0.07, 6);
            assert!(up.iter().all(|t| *t == Tone::Normal), "{hz} lively");
            // One loud word, then a real shout
            let word: Vec<Tone> = (0..16)
                .map(|_| {
                    feed(&mut m, 25, sung(hz * 1.1, 0.3));
                    m.tone
                })
                .collect();
            assert!(word.iter().all(|t| *t == Tone::Normal), "{hz} loud word");
            feed(&mut m, 200, |_| 0.0);
            feed(&mut m, 900, sung(hz * 1.1, 0.3));
            assert_eq!(m.tone, Tone::Shout, "{hz} shout");
            feed(&mut m, 400, |_| 0.0);
            assert_eq!(m.tone, Tone::Normal);
            feed(&mut m, 500, sung(hz * 2.7, 0.15));
            assert_eq!(m.tone, Tone::Scream, "{hz} scream");
        }
    }

    #[test]
    fn coughs_are_not_feelings_and_off_means_off() {
        let mut seed = 7u32;
        let mut hiss = move || {
            seed = seed.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
            seed as f32 / u32::MAX as f32 - 0.5
        };
        for (moods, pitch) in [(1, 160.0), (1, 420.0), (2, 160.0)] {
            let mut m = Meter::new();
            m.moods = moods;
            talk(&mut m, 130.0, 0.04, 40);
            // Fits of four: 60 ms burst, breath, 120 ms voiced tail, short gap
            for i in 0..RATE as usize * 2 {
                let ms = i * 1000 / RATE as usize % 500;
                let x = match ms {
                    0..=60 => 0.9 * hiss(),
                    61..=180 => 0.4 * hiss(),
                    181..=300 => sung(pitch, 0.2)(i) + 0.1 * hiss(),
                    _ => 0.0,
                };
                m.push(x, 50);
                assert_eq!(m.tone, Tone::Normal, "moods {moods} pitch {pitch} at {ms} ms");
            }
        }
        let mut m = Meter::new();
        m.moods = 0;
        feed(&mut m, 2000, sung(600.0, 0.3));
        assert_eq!(m.tone, Tone::Normal);
    }

    #[test]
    fn a_first_scream_counts_but_a_first_word_does_not() {
        let mut m = Meter::new();
        feed(&mut m, 300, sung(220.0, 0.1));
        assert_eq!(m.tone, Tone::Normal);
        let mut m = Meter::new();
        feed(&mut m, 600, sung(600.0, 0.3));
        assert_eq!(m.tone, Tone::Scream);
    }

    /// Tuning aid: `VOICE_RAW=rec.f32` (16 kHz mono f32le) lists when each tone fires.
    #[test]
    #[ignore]
    fn listen_to_a_recording() {
        let Ok(path) = std::env::var("VOICE_RAW") else { return };
        let bytes = std::fs::read(path).unwrap();
        let (mut m, mut last, mut until, mut open, mut blocks) =
            (Meter::new(), Tone::Normal, 0.0f32, 0, 0);
        m.moods = std::env::var("VOICE_MOODS").ok().and_then(|v| v.parse().ok()).unwrap_or(1);
        for (i, b) in bytes.chunks_exact(4).enumerate() {
            let Some(level) = m.push(f32::from_le_bytes(b.try_into().unwrap()), 50) else { continue };
            blocks += 1;
            open += usize::from(level > 0.0);
            let at = i as f32 / RATE as f32;
            if m.tone != Tone::Normal {
                if m.tone != last || at > until {
                    println!("{:?} {at:.1}s hz {:?} usual {:.0} Hz {:.1} dB", m.tone, m.pitch.hz(), m.usual_hz, m.usual_db);
                }
                last = m.tone;
                until = at + 1.5;
            }
        }
        println!("open {open}/{blocks}");
    }

    /// Needs a real microphone: `cargo test real_mic -- --ignored --nocapture`
    #[cfg(windows)]
    #[test]
    #[ignore]
    fn real_mic_delivers_sound() {
        use windows::Win32::System::Com::{CoInitializeEx, COINIT_MULTITHREADED};
        let generation = GENERATION.load(Ordering::SeqCst);
        std::thread::spawn(|| {
            std::thread::sleep(std::time::Duration::from_secs(4));
            GENERATION.fetch_add(1, Ordering::SeqCst);
        });
        let mut meter = Meter::new();
        unsafe {
            let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
            println!("{}", serde_json::to_string(&capture::list().unwrap()).unwrap());
            capture::listen(generation, &mut meter, &|_, _, _| {}).unwrap();
        }
        println!(
            "peak {:.1} dB, loudest block {:.1} dB, floor {:.1} dB",
            20.0 * meter.peak.max(1e-10).log10(),
            meter.max_db,
            meter.floor_db
        );
        assert!(meter.peak > 0.0, "only digital silence");
    }
}
