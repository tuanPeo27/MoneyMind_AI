// No console window behind the app in release builds on Windows.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

// The window only shows the built web app (../dist); it talks to the backend over HTTPS like the website does.
fn main() {
    tauri::Builder::default()
        .run(tauri::generate_context!())
        .expect("error while running MoneyMind AI");
}
