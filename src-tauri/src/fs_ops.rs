use serde::Serialize;
use std::fs;
use std::io::Read;
use std::path::Path;

const MAX_OPEN_BYTES: u64 = 25 * 1024 * 1024;
const MAX_LISTED_FILES: usize = 60_000;

#[derive(Serialize)]
pub struct Entry {
    name: String,
    path: String,
    is_dir: bool,
}

#[derive(Serialize)]
pub struct FileContent {
    text: String,
    binary: bool,
    too_large: bool,
}

/// Strips the `\\?\` prefix that `canonicalize` adds on Windows.
pub fn clean_path(p: &Path) -> String {
    let s = p.to_string_lossy().to_string();
    s.strip_prefix(r"\\?\").map(str::to_string).unwrap_or(s)
}

fn err<E: std::fmt::Display>(e: E) -> String {
    e.to_string()
}

pub fn looks_binary(bytes: &[u8]) -> bool {
    bytes.iter().take(8000).any(|b| *b == 0)
}

#[tauri::command]
pub fn read_dir(path: String) -> Result<Vec<Entry>, String> {
    let mut entries: Vec<Entry> = fs::read_dir(&path)
        .map_err(err)?
        .filter_map(Result::ok)
        .filter(|e| e.file_name() != ".git")
        .map(|e| {
            let is_dir = e.file_type().map(|t| t.is_dir()).unwrap_or(false);
            Entry {
                name: e.file_name().to_string_lossy().to_string(),
                path: clean_path(&e.path()),
                is_dir,
            }
        })
        .collect();
    entries.sort_by(|a, b| {
        b.is_dir
            .cmp(&a.is_dir)
            .then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase()))
    });
    Ok(entries)
}

#[tauri::command]
pub fn read_file(path: String) -> Result<FileContent, String> {
    let meta = fs::metadata(&path).map_err(err)?;
    if meta.len() > MAX_OPEN_BYTES {
        return Ok(FileContent { text: String::new(), binary: false, too_large: true });
    }
    let mut bytes = Vec::with_capacity(meta.len() as usize);
    fs::File::open(&path).map_err(err)?.read_to_end(&mut bytes).map_err(err)?;
    if looks_binary(&bytes) {
        return Ok(FileContent { text: String::new(), binary: true, too_large: false });
    }
    // Drop a UTF-8 BOM so the editor doesn't show it as a stray character.
    let body = bytes.strip_prefix(&[0xEF, 0xBB, 0xBF]).unwrap_or(&bytes);
    Ok(FileContent {
        text: String::from_utf8_lossy(body).to_string(),
        binary: false,
        too_large: false,
    })
}

#[tauri::command]
pub fn write_file(path: String, content: String) -> Result<(), String> {
    if let Some(parent) = Path::new(&path).parent() {
        fs::create_dir_all(parent).map_err(err)?;
    }
    fs::write(&path, content).map_err(err)
}

#[tauri::command]
pub fn create_file(path: String) -> Result<(), String> {
    if Path::new(&path).exists() {
        return Err(format!("{} already exists", path));
    }
    write_file(path, String::new())
}

#[tauri::command]
pub fn create_dir(path: String) -> Result<(), String> {
    if Path::new(&path).exists() {
        return Err(format!("{} already exists", path));
    }
    fs::create_dir_all(&path).map_err(err)
}

#[tauri::command]
pub fn rename_path(from: String, to: String) -> Result<(), String> {
    if Path::new(&to).exists() {
        return Err(format!("{} already exists", to));
    }
    fs::rename(&from, &to).map_err(err)
}

/// Moves a file or folder to the Recycle Bin rather than deleting it outright.
#[tauri::command]
pub fn delete_path(path: String) -> Result<(), String> {
    trash::delete(&path).map_err(err)
}

#[tauri::command]
pub fn path_exists(path: String) -> bool {
    Path::new(&path).exists()
}

/// Every file under `root`, relative and with forward slashes, honouring .gitignore.
#[tauri::command]
pub async fn list_files(root: String) -> Result<Vec<String>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let base = Path::new(&root);
        let mut out = Vec::new();
        for entry in ignore::WalkBuilder::new(base).hidden(false).build().filter_map(Result::ok) {
            if entry.file_type().map(|t| t.is_file()).unwrap_or(false) {
                if let Ok(rel) = entry.path().strip_prefix(base) {
                    let rel = rel.to_string_lossy().replace('\\', "/");
                    if !rel.starts_with(".git/") {
                        out.push(rel);
                    }
                }
            }
            if out.len() >= MAX_LISTED_FILES {
                break;
            }
        }
        out
    })
    .await
    .map_err(err)
}

#[tauri::command]
pub fn reveal_in_explorer(path: String) -> Result<(), String> {
    std::process::Command::new("explorer.exe")
        .arg(format!("/select,{}", path))
        .spawn()
        .map(|_| ())
        .map_err(err)
}
