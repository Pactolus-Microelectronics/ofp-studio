//! OFP Studio as a desktop program. The pages in ui/ do the work. This file gives them the serial port of the
//! Keyway board, a window for saving, and a place for old cards. It never touches the memory of this computer.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
mod port;

use std::fs;
use std::sync::{Mutex, PoisonError};
use tauri::{AppHandle, Emitter, Manager, State};
use tauri_plugin_dialog::DialogExt;

/// The board, while it is connected.
#[derive(Default)]
struct Board(Mutex<Option<port::Link>>);
impl Board {
    fn hold(&self) -> std::sync::MutexGuard<'_, Option<port::Link>> {
        self.0.lock().unwrap_or_else(PoisonError::into_inner)
    }
}

#[tauri::command(async)]
fn find_board() -> Option<String> {
    port::find()
}
#[tauri::command(async)]
fn connect(app: AppHandle, board: State<'_, Board>, name: String) -> Result<(), String> {
    let mut place = board.hold();
    *place = None; // the old one must close its port first
    *place = Some(port::Link::open(&name, move |line| drop(app.emit("board", line))).map_err(|e| e.to_string())?);
    Ok(())
}
#[tauri::command(async)]
fn disconnect(board: State<'_, Board>) {
    *board.hold() = None;
}
#[tauri::command(async)]
fn ask(board: State<'_, Board>, line: String) -> Result<port::Answer, String> {
    board.hold().as_mut().ok_or("no board is connected")?.ask(&line)
}

/// Letters, digits, dot, line and underscore. So a name never leaves its folder.
fn plain(name: &str) -> String {
    let s: String = name.chars().map(|c| if c.is_ascii_alphanumeric() || "._-".contains(c) { c } else { '_' }).take(80).collect();
    s.trim_start_matches('.').to_owned()
}
fn from_base64(s: &str) -> Option<Vec<u8>> {
    let mut out = Vec::with_capacity(s.len() / 4 * 3);
    let (mut bits, mut n) = (0u32, 0);
    for c in s.trim_end_matches('=').bytes() {
        let v = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/".iter().position(|&x| x == c)? as u32;
        bits = bits << 6 | v;
        n += 6;
        if n >= 8 {
            n -= 8;
            out.push((bits >> n) as u8);
        }
    }
    Some(out)
}
/// Asks the person where to save. False if they changed their mind.
#[tauri::command(async)]
fn save(app: AppHandle, name: String, data: &str) -> Result<bool, String> {
    let data = from_base64(data).ok_or("damaged data")?;
    let Some(path) = app.dialog().file().set_file_name(plain(&name)).blocking_save_file() else { return Ok(false) };
    fs::write(path.into_path().map_err(|e| e.to_string())?, data).map_err(|e| e.to_string())?;
    Ok(true)
}
/// Keeps a copy of a card before another one goes over it. Nothing is written if this fails.
#[tauri::command(async)]
fn keep(app: AppHandle, name: String, data: &str) -> Result<String, String> {
    let folder = app.path().app_data_dir().map_err(|e| e.to_string())?.join("old-cards");
    fs::create_dir_all(&folder).map_err(|e| e.to_string())?;
    let file = folder.join(format!("{}.bin", plain(&name)));
    fs::write(&file, from_base64(data).ok_or("damaged data")?).map_err(|e| e.to_string())?;
    Ok(file.display().to_string())
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(Board::default())
        .invoke_handler(tauri::generate_handler![find_board, connect, disconnect, ask, save, keep])
        .run(tauri::generate_context!())
        .expect("OFP Studio could not open its window");
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn base64() {
        assert_eq!(from_base64("AAEC/w==").unwrap(), [0, 1, 2, 255]);
        assert_eq!(from_base64("T0ZQ").unwrap(), b"OFP");
        assert!(from_base64("a b").is_none());
    }
    #[test]
    fn names_stay_in_their_folder() {
        assert_eq!(plain("../../evil"), "_.._evil");
        assert_eq!(plain("UD5-6000 a/b"), "UD5-6000_a_b");
    }
}
