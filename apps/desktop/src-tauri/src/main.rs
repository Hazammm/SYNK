// Synk's desktop app: one window that opens the Synk server set as frontendDist in tauri.conf.json.
// Release builds hide the console window on Windows.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    tauri::Builder::default()
        .run(tauri::generate_context!())
        .expect("Synk could not start");
}
