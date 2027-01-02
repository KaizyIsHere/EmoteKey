//! Goi nhan vat tai rieng: doc, nhap tu file zip, go.
//!
//! Goi la thu muc `nhan-vat/<id>` gom cac lop `<id>_<lop>.webp`. Goi kieu moi co them `nhan-vat.json`
//! ghi ten, ghi cong va vi tri mat, tay, mieng. Goi net dam (format 2) chi co `nhan-vat.json`: net va mau
//! nam o `draw`, khong co anh. Hai goi doi dau (Miku, Teto) khong can file nay.
//! Chi nhan anh WebP va so lieu: khong co gi trong goi duoc chay.

use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::fs;
use std::io::Read;
use std::path::{Path, PathBuf};

const MANIFEST: &str = "nhan-vat.json";
const MAX_ZIP_BYTES: usize = 24 * 1024 * 1024;
const MAX_ENTRIES: usize = 64;
const MAX_IMAGE_BYTES: u64 = 4 * 1024 * 1024;
const MAX_TEXT_BYTES: u64 = 64 * 1024;
const MAX_PACKS: usize = 40;

const REQUIRED: [&str; 7] = ["mo", "nham", "cuoi", "truoc", "hocmat", "dongtu", "may"];
const OPTIONAL: [&str; 7] = ["tocL", "tocR", "chom", "duoi", "tuc", "saomat", "so"];
const VOCALOID: [&str; 11] = [
    "mo", "nham", "cuoi", "truoc", "hocmat", "tocL", "tocR", "dongtu", "may", "tuc", "saomat",
];
/// Goi doi dau: (id, ten hien, lop them ngoai VOCALOID).
const LEGACY: [(&str, &str, &[&str]); 2] = [("miku", "Miku", &[]), ("teto", "Teto", &["chom"])];
const RESERVED: [&str; 9] = ["kei", "rua", "meo", "cavoi", "claude", "capy", "cao", "canhcut", "tho"];
/// Goi net dam (format 2): so net ve, do dai mot net, so buoc va do long nhau.
const MAX_PATHS: usize = 80;
const MAX_PATH_LEN: usize = 2000;
const MAX_STEPS: usize = 200;
const MAX_DEPTH: usize = 6;

type Pt = [f32; 2];

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Mouth {
    pub x: f32,
    pub y: f32,
    #[serde(default)]
    pub tilt: f32,
    #[serde(default = "one")]
    pub scale: f32,
    #[serde(default)]
    pub style: MouthStyle,
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum MouthStyle {
    /// Mieng net vien
    #[default]
    Line,
    /// Mieng hong mem, khong vien
    Soft,
}

fn one() -> f32 {
    1.0
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Colors {
    pub ink: String,
    pub skin: String,
    pub brow: String,
    pub sleeve: String,
    pub trim: String,
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Sleeves {
    /// Lien tu vai, dien ren o co tay
    #[default]
    Long,
    /// Ong tay roi, loe, ho bap tay
    Flare,
}

/// Toa do tinh tren khung hinh 224 x 278 (lop hinh that lon gap 4).
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Rig {
    pub shoulder_l: Pt,
    pub shoulder_r: Pt,
    pub eye_l: Pt,
    pub eye_r: Pt,
    pub brow_l: Pt,
    pub brow_r: Pt,
    pub cheek_l: Pt,
    pub cheek_r: Pt,
    pub chin: Pt,
    pub crown: Pt,
    pub mouth: Mouth,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub hair_l: Option<Pt>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub hair_r: Option<Pt>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub tuft: Option<Pt>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub tail: Option<Pt>,
    #[serde(default = "one")]
    pub swing: f32,
    #[serde(default)]
    pub sleeves: Sleeves,
    pub colors: Colors,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Frame {
    pub cx: f32,
    pub by: f32,
    pub s: f32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Eyes {
    pub y: f32,
    pub gap: f32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Fists {
    pub fear: Pt,
    pub rage: Pt,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Points {
    pub shoulder_l: Pt,
    pub shoulder_r: Pt,
    pub eye: Pt,
    pub crown: Pt,
    pub head: Pt,
    pub fish_crown: Pt,
    pub cover_l: Pt,
    pub cover_r: Pt,
    pub cheek_l: Pt,
    pub cheek_r: Pt,
    pub chin: Pt,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Marks {
    pub lines: Vec<[f32; 4]>,
    pub veins: Vec<[f32; 5]>,
}

/// Goc xoay = tong cac he so nhan voi chuyen dong tuong ung.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(default, deny_unknown_fields)]
pub struct SpinBy {
    pub hair: f32,
    pub hit: f32,
    pub fear: f32,
    pub rage: f32,
    pub wag: f32,
    pub pet: f32,
    pub laugh: f32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "do", rename_all = "camelCase")]
pub enum Step {
    Part {
        path: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        fill: Option<String>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        line: Option<String>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        w: Option<f32>,
    },
    Skin { path: String, top: f32 },
    Oval { x: f32, y: f32, a: f32, b: f32, fill: String },
    Mirror { steps: Vec<Step> },
    Clip { path: String, steps: Vec<Step> },
    Spin { x: f32, y: f32, by: SpinBy, steps: Vec<Step> },
}

/// Nhan vat net dam ve bang so lieu. Khop `PackDraw` trong character.ts.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Draw {
    pub frame: Frame,
    pub eyes: Eyes,
    pub mouth_y: f32,
    pub chin_y: f32,
    pub skin: String,
    pub sleeve: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub cuff: Option<String>,
    pub fists: Fists,
    pub points: Points,
    pub marks: Marks,
    pub paths: BTreeMap<String, String>,
    pub torso: Vec<Step>,
    pub head: Vec<Step>,
}

fn near(v: f32) -> bool {
    (-1000.0..=1000.0).contains(&v)
}

fn steps_ok(d: &Draw, steps: &[Step], depth: usize, count: &mut usize) -> bool {
    *count += steps.len();
    depth <= MAX_DEPTH
        && *count <= MAX_STEPS
        && steps.iter().all(|s| match s {
            Step::Part { path, fill, line, w } => {
                d.paths.contains_key(path)
                    && fill.as_deref().map_or(true, is_hex_color)
                    && line.as_deref().map_or(true, is_hex_color)
                    && w.map_or(true, |w| (0.0..=60.0).contains(&w))
            }
            Step::Skin { path, top } => d.paths.contains_key(path) && near(*top),
            Step::Oval { x, y, a, b, fill } => {
                near(*x) && near(*y) && [a, b].into_iter().all(|v| (0.0..=500.0).contains(v)) && is_hex_color(fill)
            }
            Step::Mirror { steps } => steps_ok(d, steps, depth + 1, count),
            Step::Clip { path, steps } => d.paths.contains_key(path) && steps_ok(d, steps, depth + 1, count),
            Step::Spin { x, y, by: b, steps } => {
                near(*x)
                    && near(*y)
                    && [b.hair, b.hit, b.fear, b.rage, b.wag, b.pet, b.laugh].iter().all(|k| k.abs() <= 3.0)
                    && steps_ok(d, steps, depth + 1, count)
            }
        })
}

fn draw_ok(d: &Draw) -> bool {
    let p = &d.points;
    let points = [
        p.shoulder_l, p.shoulder_r, p.eye, p.crown, p.head, p.fish_crown, p.cover_l, p.cover_r, p.cheek_l, p.cheek_r,
        p.chin, d.fists.fear, d.fists.rage,
    ];
    let path_ok = |s: &String| {
        s.len() <= MAX_PATH_LEN && s.bytes().all(|b| b.is_ascii_digit() || b"MLHVCSQTAZmlhvcsqtaz .,-".contains(&b))
    };
    points.iter().flatten().chain([&d.chin_y]).all(|v| (-100.0..=500.0).contains(v))
        && [d.frame.cx, d.frame.by, d.eyes.y, d.mouth_y].into_iter().all(near)
        && (0.05..=5.0).contains(&d.frame.s)
        && (4.0..=300.0).contains(&d.eyes.gap)
        && d.marks.lines.len() <= 12
        && d.marks.veins.len() <= 6
        && d.marks.lines.iter().flatten().chain(d.marks.veins.iter().flatten()).all(|v| near(*v))
        && d.marks.veins.iter().all(|v| v[2] >= 0.0)
        && d.paths.len() <= MAX_PATHS
        && d.paths.values().all(path_ok)
        && [Some(&d.skin), Some(&d.sleeve), d.cuff.as_ref()].into_iter().flatten().all(|s| is_hex_color(s))
        && {
            let mut count = 0;
            steps_ok(d, &d.torso, 1, &mut count) && steps_ok(d, &d.head, 1, &mut count)
        }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Manifest {
    pub format: u32,
    pub id: String,
    pub name: String,
    #[serde(default)]
    pub credit: String,
    /// format 1: goi anh
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub rig: Option<Rig>,
    /// format 2: goi net dam
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub draw: Option<Draw>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PackInfo {
    pub id: String,
    pub name: String,
    pub credit: String,
    /// Nam trong thu muc du lieu (do nut nhap dat vao) thi menu go duoc.
    pub removable: bool,
    pub parts: Vec<String>,
    pub rig: Option<Rig>,
    pub draw: Option<Draw>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportResult {
    pub id: String,
    pub name: String,
    pub updated: bool,
}

fn valid_id(id: &str) -> bool {
    (2..=24).contains(&id.len())
        && id.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-')
        && !id.starts_with('-')
        && !id.ends_with('-')
        // Ten thiet bi cua Windows khong tao thu muc duoc
        && !matches!(id, "con" | "prn" | "aux" | "nul")
        && !(id.len() == 4 && (id.starts_with("com") || id.starts_with("lpt")))
}

fn legacy(id: &str) -> Option<(&'static str, Vec<&'static str>)> {
    LEGACY
        .iter()
        .find(|(name, _, _)| *name == id)
        .map(|(_, title, extra)| (*title, VOCALOID.iter().chain(extra.iter()).copied().collect()))
}

fn is_hex_color(s: &str) -> bool {
    s.len() == 7 && s.starts_with('#') && s[1..].bytes().all(|b| b.is_ascii_hexdigit())
}

fn parse_manifest(bytes: &[u8]) -> Result<Manifest, String> {
    let bytes = bytes.strip_prefix(b"\xef\xbb\xbf").unwrap_or(bytes);
    let mut m: Manifest = serde_json::from_slice(bytes).map_err(|e| format!("info:{e}"))?;
    let bad = |what: &str| Err(format!("info:{what}"));
    if !matches!((m.format, &m.rig, &m.draw), (1, Some(_), None) | (2, None, Some(_))) {
        return bad("format");
    }
    if !valid_id(&m.id) {
        return bad("id");
    }
    if RESERVED.contains(&m.id.as_str()) || legacy(&m.id).is_some() {
        return Err(format!("reserved:{}", m.id));
    }
    let clean = |s: &str| s.chars().filter(|c| !c.is_control()).collect::<String>().trim().to_string();
    m.name = clean(&m.name);
    m.credit = clean(&m.credit);
    if m.name.is_empty() || m.name.chars().count() > 20 {
        return bad("name");
    }
    if m.credit.chars().count() > 600 {
        return bad("credit");
    }
    if let Some(d) = &m.draw {
        return if draw_ok(d) { Ok(m) } else { bad("draw") };
    }
    let Some(r) = &m.rig else { return bad("rig") };
    let mut points = vec![
        r.shoulder_l, r.shoulder_r, r.eye_l, r.eye_r, r.brow_l, r.brow_r, r.cheek_l, r.cheek_r, r.chin,
        r.crown, [r.mouth.x, r.mouth.y],
    ];
    points.extend([r.hair_l, r.hair_r, r.tuft, r.tail].into_iter().flatten());
    if points
        .iter()
        .any(|[x, y]| !(-20.0..=244.0).contains(x) || !(-20.0..=298.0).contains(y))
    {
        return bad("rig");
    }
    if r.eye_r[0] - r.eye_l[0] < 8.0
        || r.mouth.tilt.abs() > 0.8
        || !(0.3..=3.0).contains(&r.mouth.scale)
        || !(0.0..=3.0).contains(&r.swing)
    {
        return bad("rig");
    }
    let c = &r.colors;
    if ![&c.ink, &c.skin, &c.brow, &c.sleeve, &c.trim].into_iter().all(|s| is_hex_color(s)) {
        return bad("colors");
    }
    Ok(m)
}

/// Kich thuoc anh WebP co nen trong (VP8X hoac VP8L).
fn webp_size(b: &[u8]) -> Option<(u32, u32)> {
    if b.len() < 30 || &b[0..4] != b"RIFF" || &b[8..12] != b"WEBP" {
        return None;
    }
    let u24 = |i: usize| u32::from(b[i]) | u32::from(b[i + 1]) << 8 | u32::from(b[i + 2]) << 16;
    match &b[12..16] {
        // 0x02 = anh dong
        b"VP8X" if b[20] & 0x02 == 0 => Some((u24(24) + 1, u24(27) + 1)),
        b"VP8L" if b[20] == 0x2f => {
            let bits = u32::from_le_bytes([b[21], b[22], b[23], b[24]]);
            Some(((bits & 0x3fff) + 1, ((bits >> 14) & 0x3fff) + 1))
        }
        _ => None,
    }
}

fn image_ok(part: &str, bytes: &[u8]) -> bool {
    match webp_size(bytes) {
        Some((896, 1112)) => true,
        // Hai lon toc dai duoc rong hon khung
        Some((1344, 1112)) => part == "tocL" || part == "tocR",
        _ => false,
    }
}

// ---------------------------------------------------------------- doc zip

fn u16_at(b: &[u8], i: usize) -> Option<usize> {
    Some(u16::from_le_bytes(b.get(i..i + 2)?.try_into().ok()?) as usize)
}

fn u32_at(b: &[u8], i: usize) -> Option<usize> {
    Some(u32::from_le_bytes(b.get(i..i + 4)?.try_into().ok()?) as usize)
}

struct Entry<'a> {
    /// Chi phan ten cuoi: duong dan trong zip khong bao gio duoc dung de ghi file.
    name: String,
    method: usize,
    crc: u32,
    size: usize,
    data: &'a [u8],
}

fn zip_entries(b: &[u8]) -> Option<Vec<Entry<'_>>> {
    if b.len() < 22 {
        return None;
    }
    let low = b.len().saturating_sub(22 + 0xffff);
    let end = (low..=b.len() - 22).rev().find(|&i| b[i..].starts_with(b"PK\x05\x06"))?;
    let count = u16_at(b, end + 10)?;
    if count > MAX_ENTRIES {
        return None;
    }
    let mut at = u32_at(b, end + 16)?;
    let mut out = Vec::new();
    for _ in 0..count {
        if !b.get(at..)?.starts_with(b"PK\x01\x02") {
            return None;
        }
        let (flags, method) = (u16_at(b, at + 8)?, u16_at(b, at + 10)?);
        let crc = u32_at(b, at + 16)? as u32;
        let (packed, size) = (u32_at(b, at + 20)?, u32_at(b, at + 24)?);
        let (nlen, xlen, clen) = (u16_at(b, at + 28)?, u16_at(b, at + 30)?, u16_at(b, at + 32)?);
        let local = u32_at(b, at + 42)?;
        let path = String::from_utf8_lossy(b.get(at + 46..at + 46 + nlen)?).into_owned();
        at += 46 + nlen + xlen + clen;
        let name = path.rsplit(['/', '\\']).next().unwrap_or("").to_string();
        if name.is_empty() {
            continue;
        }
        // Co mat khau
        if flags & 1 != 0 || !b.get(local..)?.starts_with(b"PK\x03\x04") {
            return None;
        }
        let from = local + 30 + u16_at(b, local + 26)? + u16_at(b, local + 28)?;
        let data = b.get(from..from.checked_add(packed)?)?;
        out.push(Entry { name, method, crc, size, data });
    }
    Some(out)
}

fn unpack(e: &Entry<'_>, limit: u64) -> Option<Vec<u8>> {
    if e.size as u64 > limit {
        return None;
    }
    let mut out = Vec::with_capacity(e.size);
    match e.method {
        0 => out.extend_from_slice(e.data),
        // Doc qua gioi han 1 byte de bat zip khai gian kich thuoc
        8 => {
            flate2::read::DeflateDecoder::new(e.data).take(limit + 1).read_to_end(&mut out).ok()?;
        }
        _ => return None,
    }
    let mut crc = flate2::Crc::new();
    crc.update(&out);
    (out.len() == e.size && crc.sum() == e.crc).then_some(out)
}

struct Incoming {
    id: String,
    name: String,
    files: BTreeMap<String, Vec<u8>>,
}

/// Loi tra ve dang `ma:chi tiet`, menu dich ra cau.
fn read_pack_zip(bytes: &[u8]) -> Result<Incoming, String> {
    if bytes.len() > MAX_ZIP_BYTES {
        return Err("zip:size".into());
    }
    let entries = zip_entries(bytes).ok_or("zip:read")?;
    let find = |name: &str| entries.iter().filter(|e| e.name.eq_ignore_ascii_case(name)).collect::<Vec<_>>();
    let mut files = BTreeMap::new();
    let (id, name, required, optional) = match find(MANIFEST).as_slice() {
        [e] => {
            let m = parse_manifest(&unpack(e, MAX_TEXT_BYTES).ok_or("zip:read")?)?;
            let text = serde_json::to_vec_pretty(&m).map_err(|e| format!("info:{e}"))?;
            files.insert(MANIFEST.to_string(), text);
            if m.draw.is_some() {
                (m.id, m.name, Vec::new(), Vec::new())
            } else {
                (m.id, m.name, REQUIRED.to_vec(), OPTIONAL.to_vec())
            }
        }
        [] => {
            let found: Vec<_> = LEGACY
                .iter()
                .filter(|(id, _, _)| !find(&format!("{id}_mo.webp")).is_empty())
                .collect();
            let [(id, title, _)] = found.as_slice() else {
                return Err("nopack:".into());
            };
            let (_, parts) = legacy(id).ok_or("nopack:")?;
            (id.to_string(), title.to_string(), parts, Vec::new())
        }
        _ => return Err("nopack:".into()),
    };
    for (part, must) in required.iter().map(|p| (*p, true)).chain(optional.iter().map(|p| (*p, false))) {
        let file = format!("{id}_{part}.webp");
        match find(&file).as_slice() {
            [e] => {
                let data = unpack(e, MAX_IMAGE_BYTES).ok_or_else(|| format!("image:{file}"))?;
                if !image_ok(part, &data) {
                    return Err(format!("image:{file}"));
                }
                files.insert(file, data);
            }
            [] if !must => {}
            [] => return Err(format!("missing:{file}")),
            _ => return Err(format!("image:{file}")),
        }
    }
    // Giu kem file ghi cong neu co
    if let [e] = find("GHI-CONG.txt").as_slice() {
        if let Some(text) = unpack(e, MAX_TEXT_BYTES) {
            files.insert("GHI-CONG.txt".into(), text);
        }
    }
    Ok(Incoming { id, name, files })
}

// ---------------------------------------------------------------- thu muc goi

fn data_root() -> PathBuf {
    crate::config::app_data_dir().join("nhan-vat")
}

/// Goi nhap bang nut duoc uu tien hon goi chep tay canh file exe.
fn roots() -> Vec<(PathBuf, bool)> {
    let mut out = vec![(data_root(), true)];
    if let Some(dir) = std::env::current_exe().ok().and_then(|e| e.parent().map(Path::to_path_buf)) {
        out.push((dir.join("nhan-vat"), false));
    }
    out
}

fn has_image(dir: &Path, id: &str, part: &str) -> bool {
    fs::metadata(dir.join(format!("{id}_{part}.webp")))
        .map(|m| m.is_file() && m.len() > 0 && m.len() <= MAX_IMAGE_BYTES)
        .unwrap_or(false)
}

fn read_pack(root: &Path, id: &str, removable: bool) -> Option<PackInfo> {
    if !valid_id(id) || RESERVED.contains(&id) {
        return None;
    }
    let dir = root.join(id);
    let owned = |parts: &[&str]| parts.iter().map(|p| p.to_string()).collect::<Vec<_>>();
    if let Some((title, parts)) = legacy(id) {
        return parts.iter().all(|p| has_image(&dir, id, p)).then(|| PackInfo {
            id: id.to_string(),
            name: title.to_string(),
            credit: String::new(),
            removable,
            parts: owned(&parts),
            rig: None,
            draw: None,
        });
    }
    let file = dir.join(MANIFEST);
    if fs::metadata(&file).ok()?.len() > MAX_TEXT_BYTES {
        return None;
    }
    let m = parse_manifest(&fs::read(file).ok()?).ok()?;
    if m.id != id {
        return None;
    }
    if m.draw.is_some() {
        return Some(PackInfo { id: m.id, name: m.name, credit: m.credit, removable, parts: Vec::new(), rig: None, draw: m.draw });
    }
    if !REQUIRED.iter().all(|p| has_image(&dir, id, p)) {
        return None;
    }
    let mut parts = owned(&REQUIRED);
    parts.extend(OPTIONAL.iter().filter(|p| has_image(&dir, id, p)).map(|p| p.to_string()));
    Some(PackInfo { id: m.id, name: m.name, credit: m.credit, removable, parts, rig: m.rig, draw: None })
}

fn find_pack(id: &str) -> Option<(PathBuf, PackInfo)> {
    roots()
        .into_iter()
        .find_map(|(root, removable)| read_pack(&root, id, removable).map(|info| (root.join(id), info)))
}

pub fn has(id: &str) -> bool {
    find_pack(id).is_some()
}

pub fn list() -> Vec<PackInfo> {
    let mut out: BTreeMap<String, PackInfo> = BTreeMap::new();
    for (root, removable) in roots() {
        let Ok(dirs) = fs::read_dir(&root) else { continue };
        for entry in dirs.flatten().take(500) {
            let Ok(id) = entry.file_name().into_string() else { continue };
            if out.len() >= MAX_PACKS || out.contains_key(&id) {
                continue;
            }
            if let Some(info) = read_pack(&root, &id, removable) {
                out.insert(id, info);
            }
        }
    }
    out.into_values().collect()
}

pub fn load_image(id: &str, part: &str) -> Option<Vec<u8>> {
    let (dir, info) = find_pack(id)?;
    let part = info.parts.iter().find(|p| *p == part)?;
    fs::read(dir.join(format!("{id}_{part}.webp"))).ok()
}

fn install(root: &Path, pack: &Incoming) -> std::io::Result<bool> {
    let stamp = std::process::id();
    // Ten tam co dau cham nen khong bao gio la id hop le
    let (tmp, old) = (root.join(format!(".{}-{stamp}.moi", pack.id)), root.join(format!(".{}-{stamp}.cu", pack.id)));
    let dir = root.join(&pack.id);
    let _ = fs::remove_dir_all(&tmp);
    let _ = fs::remove_dir_all(&old);
    fs::create_dir_all(&tmp)?;
    let written = pack.files.iter().try_for_each(|(name, data)| fs::write(tmp.join(name), data));
    if let Err(err) = written {
        let _ = fs::remove_dir_all(&tmp);
        return Err(err);
    }
    let updated = dir.exists();
    if updated {
        if let Err(err) = fs::rename(&dir, &old) {
            let _ = fs::remove_dir_all(&tmp);
            return Err(err);
        }
    }
    if let Err(err) = fs::rename(&tmp, &dir) {
        if updated {
            let _ = fs::rename(&old, &dir);
        }
        let _ = fs::remove_dir_all(&tmp);
        return Err(err);
    }
    let _ = fs::remove_dir_all(&old);
    Ok(updated)
}

pub fn import(bytes: &[u8]) -> Result<ImportResult, String> {
    let pack = read_pack_zip(bytes)?;
    let root = data_root();
    let known = has(&pack.id);
    if !known && list().len() >= MAX_PACKS {
        return Err("write:full".into());
    }
    let replaced = install(&root, &pack).map_err(|e| format!("write:{e}"))?;
    Ok(ImportResult { id: pack.id, name: pack.name, updated: replaced || known })
}

/// Nhu `import`, tu file nguoi dung vua chon.
pub fn import_file(path: &std::path::Path) -> Result<ImportResult, String> {
    let meta = std::fs::metadata(path).map_err(|_| "zip:read")?;
    if meta.len() > MAX_ZIP_BYTES as u64 {
        return Err("zip:size".into());
    }
    import(&std::fs::read(path).map_err(|_| "zip:read")?)
}

/// Chi go goi do nut nhap dat vao thu muc du lieu.
pub fn remove(id: &str) -> Result<(), String> {
    let root = data_root();
    if read_pack(&root, id, true).is_none() {
        return Err("nopack:".into());
    }
    fs::remove_dir_all(root.join(id)).map_err(|e| format!("write:{e}"))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn webp(w: u32, h: u32) -> Vec<u8> {
        let mut b = b"RIFF\0\0\0\0WEBPVP8X\x0a\0\0\0\x10\0\0\0".to_vec();
        b.extend_from_slice(&(w - 1).to_le_bytes()[..3]);
        b.extend_from_slice(&(h - 1).to_le_bytes()[..3]);
        b.extend_from_slice(&[7; 40]);
        b
    }

    fn zip(files: &[(&str, Vec<u8>)], deflate: bool) -> Vec<u8> {
        use std::io::Write;
        let (mut out, mut dir) = (Vec::new(), Vec::new());
        for (name, data) in files {
            let mut crc = flate2::Crc::new();
            crc.update(data);
            let body = if deflate {
                let mut e = flate2::write::DeflateEncoder::new(Vec::new(), flate2::Compression::fast());
                e.write_all(data).unwrap();
                e.finish().unwrap()
            } else {
                data.clone()
            };
            let at = out.len() as u32;
            let mut common = vec![20, 0, 0, 0, if deflate { 8 } else { 0 }, 0, 0, 0, 0, 0];
            common.extend(crc.sum().to_le_bytes());
            common.extend((body.len() as u32).to_le_bytes());
            common.extend((data.len() as u32).to_le_bytes());
            common.extend((name.len() as u16).to_le_bytes());
            common.extend([0, 0]);
            out.extend(b"PK\x03\x04");
            out.extend(&common);
            out.extend(name.as_bytes());
            out.extend(&body);
            dir.extend(b"PK\x01\x02\x14\x00");
            dir.extend(&common);
            dir.extend([0; 10]);
            dir.extend(at.to_le_bytes());
            dir.extend(name.as_bytes());
        }
        let at = out.len() as u32;
        let n = (files.len() as u16).to_le_bytes();
        let size = (dir.len() as u32).to_le_bytes();
        out.extend(&dir);
        out.extend(b"PK\x05\x06\0\0\0\0");
        out.extend(n);
        out.extend(n);
        out.extend(size);
        out.extend(at.to_le_bytes());
        out.extend([0, 0]);
        out
    }

    fn manifest(id: &str) -> String {
        format!(
            r##"{{"format":1,"id":"{id}","name":"Thu","credit":"ai do","rig":{{"shoulderL":[90,180],"shoulderR":[136,180],
            "eyeL":[88,141],"eyeR":[137,141],"browL":[85,112],"browR":[133,111],"cheekL":[82,157],"cheekR":[144,157],
            "chin":[125,169],"crown":[113,32],"mouth":{{"x":112,"y":158}},
            "colors":{{"ink":"#17182f","skin":"#fbe2d6","brow":"#1d1c3a","sleeve":"#383763","trim":"#e8d3b0"}}}}}}"##
        )
    }

    fn pack(id: &str) -> Vec<(String, Vec<u8>)> {
        let mut f: Vec<(String, Vec<u8>)> =
            REQUIRED.iter().map(|p| (format!("x/{id}_{p}.webp"), webp(896, 1112))).collect();
        f.push((format!("x/{MANIFEST}"), manifest(id).into_bytes()));
        f
    }

    fn zipped(files: &[(String, Vec<u8>)], deflate: bool) -> Vec<u8> {
        zip(&files.iter().map(|(n, d)| (n.as_str(), d.clone())).collect::<Vec<_>>(), deflate)
    }

    fn err(bytes: &[u8]) -> String {
        read_pack_zip(bytes).err().unwrap_or_else(|| "ok".into())
    }

    #[test]
    fn reads_new_and_legacy_packs() {
        for deflate in [false, true] {
            let got = read_pack_zip(&zipped(&pack("ban-moi"), deflate)).unwrap();
            assert_eq!((got.id.as_str(), got.name.as_str(), got.files.len()), ("ban-moi", "Thu", 8));
        }
        let (_, parts) = legacy("teto").unwrap();
        let mut old: Vec<(String, Vec<u8>)> = parts
            .iter()
            .map(|p| {
                let w = if p.starts_with("toc") { 1344 } else { 896 };
                (format!("nhan-vat/teto/teto_{p}.webp"), webp(w, 1112))
            })
            .collect();
        assert_eq!(read_pack_zip(&zipped(&old, true)).unwrap().id, "teto");
        old.retain(|(n, _)| !n.ends_with("_chom.webp"));
        assert_eq!(err(&zipped(&old, true)), "missing:teto_chom.webp");
    }

    #[test]
    fn rejects_broken_or_hostile_zips() {
        assert_eq!(err(b"khong phai zip"), "zip:read");
        assert_eq!(err(&zip(&[("a.txt", b"x".to_vec())], false)), "nopack:");
        // Cat cut o moi vi tri deu khong duoc sap
        let good = zipped(&pack("ban-moi"), true);
        for n in (0..good.len()).step_by(7) {
            assert!(read_pack_zip(&good[..n]).is_err());
        }
        // Lat tung byte: chap nhan hoac tu choi, mien khong sap
        for i in (0..good.len()).step_by(3) {
            let mut b = good.clone();
            b[i] ^= 0xff;
            let _ = read_pack_zip(&b);
        }
        // Zip khai kich thuoc nho hon that
        let mut files = pack("ban-moi");
        files[0].1 = vec![0; MAX_IMAGE_BYTES as usize + 10];
        assert!(err(&zipped(&files, true)).starts_with("image:"));
        files[0].1 = b"MZ khong phai anh, khong phai anh, khong phai anh".to_vec();
        assert!(err(&zipped(&files, true)).starts_with("image:"));
        files[0].1 = webp(4000, 4000);
        assert!(err(&zipped(&files, true)).starts_with("image:"));
    }

    #[test]
    fn manifest_is_checked() {
        let with = |from: &str, to: &str| parse_manifest(manifest("ban-moi").replace(from, to).as_bytes());
        assert!(with("", "").is_ok());
        for bad in ["..", "a/b", "A", "x", "con", "com1", "-a", "a.b"] {
            assert!(parse_manifest(manifest(bad).as_bytes()).is_err(), "{bad}");
        }
        for id in ["kei", "tho", "miku"] {
            assert_eq!(parse_manifest(manifest(id).as_bytes()).unwrap_err(), format!("reserved:{id}"));
        }
        assert!(with("\"format\":1", "\"format\":2").is_err());
        assert!(with("[88,141]", "[88,9999]").is_err());
        assert!(with("#17182f", "red;x:1").is_err());
        assert!(with("\"Thu\"", "\"\"").is_err());
        assert_eq!(with("", "").unwrap().rig.unwrap().sleeves, Sleeves::Long);
        assert_eq!(with("\"rig\":{", "\"rig\":{\"sleeves\":\"flare\",").unwrap().rig.unwrap().sleeves, Sleeves::Flare);
        assert!(with("\"rig\":{", "\"rig\":{\"sleeves\":\"x\",").is_err());
        assert_eq!(with("", "").unwrap().rig.unwrap().mouth.style, MouthStyle::Line);
        assert_eq!(with("\"y\":158", "\"y\":158,\"style\":\"soft\"").unwrap().rig.unwrap().mouth.style, MouthStyle::Soft);
        assert!(with("\"y\":158", "\"y\":158,\"style\":\"x\"").is_err());
        assert_eq!(with("\"Thu\"", "\" A\\n<b> \"").unwrap().name, "A<b>");
    }

    fn drawn(id: &str) -> String {
        format!(
            r##"{{"format":2,"id":"{id}","name":"Net","draw":{{"frame":{{"cx":166,"by":440,"s":0.66}},"eyes":{{"y":205,"gap":41}},
            "mouthY":236,"chinY":192,"skin":"#fff1e8","sleeve":"#d2b29e","fists":{{"fear":[176,222],"rage":[96,196]}},
            "points":{{"shoulderL":[151,199],"shoulderR":[249,199],"eye":[200,145],"crown":[200,36],"head":[200,120],
            "fishCrown":[200,46],"coverL":[169,149],"coverR":[231,149],"cheekL":[166,168],"cheekR":[234,168],"chin":[226,188]}},
            "marks":{{"lines":[[84,82,70,110]],"veins":[[272,92,21,0.35,0]]}},"paths":{{"a":"M0 0L10 -5.5Z"}},
            "torso":[{{"do":"part","path":"a","fill":"#ffffff"}}],
            "head":[{{"do":"mirror","steps":[{{"do":"spin","x":1,"y":2,"by":{{"hair":-0.4}},"steps":[{{"do":"skin","path":"a","top":9}}]}}]}}]}}}}"##
        )
    }

    #[test]
    fn drawn_packs_need_no_images() {
        let root = std::env::temp_dir().join(format!("emotekey-net-{}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        let p = read_pack_zip(&zip(&[("x/nhan-vat.json", drawn("ban-net").into_bytes())], true)).unwrap();
        assert_eq!(p.files.len(), 1);
        install(&root, &p).unwrap();
        let info = read_pack(&root, "ban-net", true).unwrap();
        assert!(info.draw.is_some() && info.rig.is_none() && info.parts.is_empty());
        let _ = fs::remove_dir_all(&root);

        let with = |from: &str, to: &str| {
            let text = drawn("ban-net");
            assert!(text.contains(from), "{from}");
            parse_manifest(text.replacen(from, to, 1).as_bytes())
        };
        for (from, to) in [
            ("\"format\":2", "\"format\":1"),
            ("M0 0L10 -5.5Z", "M0 0<script>"),
            ("\"path\":\"a\"", "\"path\":\"b\""),
            ("#ffffff", "url(x)"),
            ("\"do\":\"part\"", "\"do\":\"run\""),
            ("\"hair\":-0.4", "\"hair\":99"),
            ("\"hair\":-0.4", "\"x\":1"),
            ("\"s\":0.66", "\"s\":0"),
            ("[200,145]", "[200,9999]"),
        ] {
            assert!(with(from, to).is_err(), "{to}");
        }
        let many = vec![r##"{"do":"part","path":"a"}"##; MAX_STEPS + 1].join(",");
        assert!(with(r##"{"do":"part","path":"a","fill":"#ffffff"}"##, &many).is_err());
        let deep = (0..MAX_DEPTH).fold(r##"{"do":"part","path":"a"}"##.to_string(), |s, _| format!(r##"{{"do":"mirror","steps":[{s}]}}"##));
        assert!(with(r##"{"do":"part","path":"a","fill":"#ffffff"}"##, &deep).is_err());
    }

    #[test]
    fn install_replaces_and_reads_back() {
        let root = std::env::temp_dir().join(format!("emotekey-goi-{}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        let p = read_pack_zip(&zipped(&pack("ban-moi"), true)).unwrap();
        assert!(!install(&root, &p).unwrap());
        fs::write(root.join("ban-moi").join("rac.txt"), "x").unwrap();
        assert!(install(&root, &p).unwrap());
        assert!(!root.join("ban-moi").join("rac.txt").exists());
        let info = read_pack(&root, "ban-moi", true).unwrap();
        assert!(info.removable && info.rig.is_some() && info.parts.len() == 7);
        assert!(read_pack(&root, "../ban-moi", true).is_none());
        assert_eq!(fs::read_dir(&root).unwrap().count(), 1);
        fs::remove_file(root.join("ban-moi").join("ban-moi_may.webp")).unwrap();
        assert!(read_pack(&root, "ban-moi", true).is_none());
        let _ = fs::remove_dir_all(&root);
    }
}
