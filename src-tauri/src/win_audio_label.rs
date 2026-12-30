//! Sound is played by WebView2's audio process, so the Windows volume mixer shows the WebView2
//! icon. Label those audio sessions with this app's own name and icon.

use std::collections::{HashMap, HashSet};
use std::time::Duration;

use windows::core::{Interface, HSTRING};
use windows::Win32::Foundation::CloseHandle;
use windows::Win32::Media::Audio::{
    eRender, IAudioSessionControl2, IAudioSessionManager2, IMMDeviceEnumerator, MMDeviceEnumerator,
    DEVICE_STATE_ACTIVE,
};
use windows::Win32::System::Com::{
    CoCreateInstance, CoInitializeEx, CoTaskMemFree, CLSCTX_ALL, COINIT_MULTITHREADED,
};
use windows::Win32::System::Diagnostics::ToolHelp::{
    CreateToolhelp32Snapshot, Process32FirstW, Process32NextW, PROCESSENTRY32W, TH32CS_SNAPPROCESS,
};

const APP_NAME: &str = "EmoteKey";
/// Sessions come and go (first sound, output device change, WebView2 restart), so look again.
const RECHECK: Duration = Duration::from_secs(4);

/// pid -> (parent pid, lowercase exe name)
type Processes = HashMap<u32, (u32, String)>;

pub fn spawn() {
    let Ok(exe) = std::env::current_exe() else {
        return;
    };
    let icon = HSTRING::from(format!("{},0", exe.display()));
    let _ = std::thread::Builder::new()
        .name("audio-label".into())
        .spawn(move || {
            if unsafe { CoInitializeEx(None, COINIT_MULTITHREADED) }.is_err() {
                return;
            }
            loop {
                let _ = unsafe { label_sessions(&icon) };
                std::thread::sleep(RECHECK);
            }
        });
}

unsafe fn label_sessions(icon: &HSTRING) -> windows::core::Result<()> {
    let devices: IMMDeviceEnumerator = CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)?;
    let endpoints = devices.EnumAudioEndpoints(eRender, DEVICE_STATE_ACTIVE)?;
    let mut processes: Option<(Processes, HashSet<u32>)> = None;
    for d in 0..endpoints.GetCount()? {
        let Ok(manager) = endpoints
            .Item(d)
            .and_then(|dev| dev.Activate::<IAudioSessionManager2>(CLSCTX_ALL, None))
        else {
            continue;
        };
        let sessions = manager.GetSessionEnumerator()?;
        for s in 0..sessions.GetCount()? {
            let Ok(session) = sessions
                .GetSession(s)
                .and_then(|c| c.cast::<IAudioSessionControl2>())
            else {
                continue;
            };
            // An icon already set is either ours or another app's: nothing to do.
            let Ok(path) = session.GetIconPath() else {
                continue;
            };
            let has_icon = !path.is_null() && !path.is_empty();
            CoTaskMemFree(Some(path.0 as *const _));
            if has_icon {
                continue;
            }
            let Ok(pid) = session.GetProcessId() else {
                continue;
            };
            let (table, roots) =
                processes.get_or_insert_with(|| (snapshot_processes(), own_window_processes()));
            if is_our_webview(table, pid, roots) {
                let _ = session.SetDisplayName(&HSTRING::from(APP_NAME), std::ptr::null());
                let _ = session.SetIconPath(icon, std::ptr::null());
            }
        }
    }
    Ok(())
}

unsafe fn snapshot_processes() -> Processes {
    let mut out = Processes::new();
    let Ok(snap) = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0) else {
        return out;
    };
    let mut entry = PROCESSENTRY32W {
        dwSize: std::mem::size_of::<PROCESSENTRY32W>() as u32,
        ..Default::default()
    };
    let mut more = Process32FirstW(snap, &mut entry).is_ok();
    while more {
        let len = entry.szExeFile.iter().position(|c| *c == 0).unwrap_or(0);
        let name = String::from_utf16_lossy(&entry.szExeFile[..len]).to_lowercase();
        out.insert(entry.th32ProcessID, (entry.th32ParentProcessID, name));
        more = Process32NextW(snap, &mut entry).is_ok();
    }
    let _ = CloseHandle(snap);
    out
}

/// Processes that own a window inside one of this app's windows. WebView2's browser process does,
/// and this holds even when the app runs as administrator: WebView2 is then started through
/// Explorer, so it is not a child process of the app.
unsafe fn own_window_processes() -> HashSet<u32> {
    use windows_sys::Win32::Foundation::{HWND, LPARAM};
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        EnumChildWindows, EnumWindows, GetWindowThreadProcessId,
    };

    unsafe extern "system" fn child(hwnd: HWND, out: LPARAM) -> i32 {
        let mut pid = 0;
        GetWindowThreadProcessId(hwnd, &mut pid);
        (*(out as *mut HashSet<u32>)).insert(pid);
        1
    }
    unsafe extern "system" fn top(hwnd: HWND, out: LPARAM) -> i32 {
        let mut pid = 0;
        GetWindowThreadProcessId(hwnd, &mut pid);
        if pid == std::process::id() {
            EnumChildWindows(hwnd, Some(child), out);
        }
        1
    }
    let mut pids = HashSet::new();
    EnumWindows(Some(top), &mut pids as *mut HashSet<u32> as LPARAM);
    pids
}

/// True for a WebView2 process that is, or descends from, one hosted in this app's windows.
fn is_our_webview(table: &Processes, pid: u32, roots: &HashSet<u32>) -> bool {
    let mut current = pid;
    // Bounded: parent ids can be stale and form a loop.
    for _ in 0..8 {
        match table.get(&current) {
            Some((parent, name)) if name == "msedgewebview2.exe" => {
                if roots.contains(&current) {
                    return true;
                }
                current = *parent;
            }
            _ => return false,
        }
    }
    false
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_webviews_hosted_by_this_app_match() {
        let wv = "msedgewebview2.exe".to_string();
        let table: Processes = HashMap::from([
            (10, (1, "emotekey.exe".to_string())),
            // Started through Explorer (pid 1), as when the app runs as administrator.
            (11, (1, wv.clone())),
            (12, (11, wv.clone())),
            (20, (1, "other.exe".to_string())),
            (21, (20, wv.clone())),
            (30, (31, wv.clone())),
            (31, (30, wv)),
            (40, (10, "helper.exe".to_string())),
        ]);
        let roots = HashSet::from([10, 11]);
        assert!(is_our_webview(&table, 11, &roots));
        assert!(is_our_webview(&table, 12, &roots));
        for pid in [0, 10, 20, 21, 30, 40, 99] {
            assert!(!is_our_webview(&table, pid, &roots), "pid {pid}");
        }
    }
}
