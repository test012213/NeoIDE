use serde::Serialize;
use std::os::windows::process::CommandExt;
use std::process::Command;

/// Keeps git from flashing a console window for every call.
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

#[derive(Serialize)]
pub struct GitFile {
    path: String,
    /// Staged state (porcelain X column).
    index: String,
    /// Working-tree state (porcelain Y column).
    worktree: String,
}

#[derive(Serialize)]
pub struct GitStatus {
    branch: String,
    upstream: Option<String>,
    ahead: u32,
    behind: u32,
    files: Vec<GitFile>,
}

fn git(root: &str, args: &[&str]) -> Result<String, String> {
    let out = Command::new("git")
        .args(args)
        .current_dir(root)
        .env("GIT_TERMINAL_PROMPT", "0")
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .map_err(|e| format!("Git isn't available: {}", e))?;
    if out.status.success() {
        Ok(String::from_utf8_lossy(&out.stdout).to_string())
    } else {
        let msg = String::from_utf8_lossy(&out.stderr).trim().to_string();
        Err(if msg.is_empty() { "Git command failed".into() } else { msg })
    }
}

fn parse_branch_header(header: &str, status: &mut GitStatus) {
    // "## main...origin/main [ahead 1, behind 2]" or "## No commits yet on main"
    let h = header.trim_start_matches("## ");
    if let Some(rest) = h.strip_prefix("No commits yet on ") {
        status.branch = rest.to_string();
        return;
    }
    let (names, tracking) = match h.find(" [") {
        Some(i) => (&h[..i], Some(&h[i + 2..h.len().saturating_sub(1)])),
        None => (h, None),
    };
    match names.split_once("...") {
        Some((b, u)) => {
            status.branch = b.to_string();
            status.upstream = Some(u.to_string());
        }
        None => status.branch = names.to_string(),
    }
    if let Some(t) = tracking {
        for part in t.split(", ") {
            if let Some(n) = part.strip_prefix("ahead ") {
                status.ahead = n.parse().unwrap_or(0);
            } else if let Some(n) = part.strip_prefix("behind ") {
                status.behind = n.parse().unwrap_or(0);
            }
        }
    }
}

/// Returns `None` when the folder isn't inside a git repository.
#[tauri::command]
pub fn git_status(root: String) -> Result<Option<GitStatus>, String> {
    if git(&root, &["rev-parse", "--is-inside-work-tree"]).is_err() {
        return Ok(None);
    }
    let raw = git(&root, &["status", "--porcelain=v1", "-b", "-z", "-uall"])?;
    let mut status = GitStatus { branch: String::new(), upstream: None, ahead: 0, behind: 0, files: vec![] };
    let mut parts = raw.split('\0').filter(|s| !s.is_empty());
    while let Some(entry) = parts.next() {
        if entry.starts_with("## ") {
            parse_branch_header(entry, &mut status);
            continue;
        }
        if entry.len() < 4 {
            continue;
        }
        let x = &entry[0..1];
        let y = &entry[1..2];
        if x == "R" || x == "C" {
            // Renames carry the original path as the next NUL-separated field.
            parts.next();
        }
        status.files.push(GitFile { path: entry[3..].to_string(), index: x.into(), worktree: y.into() });
    }
    Ok(Some(status))
}

/// File contents at HEAD, used as the left side of a diff. Empty for new files.
#[tauri::command]
pub fn git_show_head(root: String, rel: String) -> Result<String, String> {
    Ok(git(&root, &["show", &format!("HEAD:{}", rel)]).unwrap_or_default())
}

fn with_paths<'a>(base: &[&'a str], paths: &'a [String]) -> Vec<&'a str> {
    let mut args = base.to_vec();
    args.push("--");
    args.extend(paths.iter().map(String::as_str));
    args
}

#[tauri::command]
pub fn git_stage(root: String, paths: Vec<String>) -> Result<(), String> {
    git(&root, &with_paths(&["add", "-A"], &paths)).map(|_| ())
}

#[tauri::command]
pub fn git_unstage(root: String, paths: Vec<String>) -> Result<(), String> {
    git(&root, &with_paths(&["restore", "--staged"], &paths))
        .or_else(|_| git(&root, &with_paths(&["rm", "--cached", "-r", "-q"], &paths)))
        .map(|_| ())
}

#[tauri::command]
pub fn git_discard(root: String, paths: Vec<String>) -> Result<(), String> {
    git(&root, &with_paths(&["restore"], &paths)).map(|_| ())
}

#[tauri::command]
pub fn git_commit(root: String, message: String) -> Result<(), String> {
    git(&root, &["commit", "-m", &message]).map(|_| ())
}

#[tauri::command]
pub fn git_init(root: String) -> Result<(), String> {
    git(&root, &["init"]).map(|_| ())
}

#[tauri::command]
pub fn git_branches(root: String) -> Result<Vec<String>, String> {
    Ok(git(&root, &["branch", "--format=%(refname:short)"])?
        .lines()
        .map(str::to_string)
        .filter(|s| !s.is_empty())
        .collect())
}

#[tauri::command]
pub fn git_checkout(root: String, branch: String, create: bool) -> Result<(), String> {
    let args: Vec<&str> = if create { vec!["switch", "-c", &branch] } else { vec!["switch", &branch] };
    git(&root, &args).map(|_| ())
}

#[tauri::command]
pub async fn git_pull(root: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || git(&root, &["pull", "--ff-only"]))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn git_push(root: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || git(&root, &["push"]))
        .await
        .map_err(|e| e.to_string())?
}
