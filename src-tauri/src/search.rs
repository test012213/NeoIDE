use regex::{Regex, RegexBuilder};
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::Path;

const MAX_MATCHES: usize = 5_000;
const MAX_FILE_BYTES: u64 = 4 * 1024 * 1024;

#[derive(Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct SearchOptions {
    query: String,
    is_regex: bool,
    case_sensitive: bool,
    whole_word: bool,
}

#[derive(Serialize)]
pub struct LineMatch {
    line: usize,
    /// UTF-16 column offsets so the editor can highlight the exact range.
    start: usize,
    end: usize,
    text: String,
}

#[derive(Serialize)]
pub struct FileMatches {
    path: String,
    rel: String,
    matches: Vec<LineMatch>,
}

#[derive(Serialize)]
pub struct SearchResult {
    files: Vec<FileMatches>,
    truncated: bool,
}

fn build_regex(o: &SearchOptions) -> Result<Regex, String> {
    let mut pattern = if o.is_regex { o.query.clone() } else { regex::escape(&o.query) };
    if o.whole_word {
        pattern = format!(r"\b(?:{})\b", pattern);
    }
    RegexBuilder::new(&pattern)
        .case_insensitive(!o.case_sensitive)
        .build()
        .map_err(|e| format!("Invalid search pattern: {}", e))
}

fn utf16_len(s: &str) -> usize {
    s.encode_utf16().count()
}

/// Calls `f` with the text of each searchable file under `root`.
fn for_each_text_file(root: &str, mut f: impl FnMut(&Path, String) -> bool) {
    let walker = ignore::WalkBuilder::new(root).hidden(false).build();
    for entry in walker.filter_map(Result::ok) {
        if !entry.file_type().map(|t| t.is_file()).unwrap_or(false) {
            continue;
        }
        let path = entry.path();
        if path.components().any(|c| c.as_os_str() == ".git") {
            continue;
        }
        if entry.metadata().map(|m| m.len() > MAX_FILE_BYTES).unwrap_or(true) {
            continue;
        }
        let Ok(bytes) = fs::read(path) else { continue };
        if crate::fs_ops::looks_binary(&bytes) {
            continue;
        }
        let Ok(text) = String::from_utf8(bytes) else { continue };
        if !f(path, text) {
            break;
        }
    }
}

#[tauri::command]
pub async fn search_in_files(root: String, options: SearchOptions) -> Result<SearchResult, String> {
    if options.query.is_empty() {
        return Ok(SearchResult { files: vec![], truncated: false });
    }
    let re = build_regex(&options)?;
    tauri::async_runtime::spawn_blocking(move || {
        let base = Path::new(&root).to_path_buf();
        let mut files = Vec::new();
        let mut total = 0usize;
        let mut truncated = false;
        for_each_text_file(&root, |path, text| {
            let mut matches = Vec::new();
            for (i, line) in text.lines().enumerate() {
                for m in re.find_iter(line) {
                    if m.start() == m.end() {
                        continue;
                    }
                    let start = utf16_len(&line[..m.start()]);
                    matches.push(LineMatch {
                        line: i + 1,
                        start,
                        end: start + utf16_len(m.as_str()),
                        text: line.chars().take(400).collect(),
                    });
                    total += 1;
                }
            }
            if !matches.is_empty() {
                let rel = path.strip_prefix(&base).unwrap_or(path).to_string_lossy().replace('\\', "/");
                files.push(FileMatches { path: crate::fs_ops::clean_path(path), rel, matches });
            }
            if total >= MAX_MATCHES {
                truncated = true;
                return false;
            }
            true
        });
        SearchResult { files, truncated }
    })
    .await
    .map_err(|e| e.to_string())
}

/// Replaces every match across the workspace. Returns the number of replacements.
#[tauri::command]
pub async fn replace_in_files(root: String, options: SearchOptions, replacement: String) -> Result<usize, String> {
    let re = build_regex(&options)?;
    tauri::async_runtime::spawn_blocking(move || {
        let mut count = 0usize;
        let mut failure: Option<String> = None;
        for_each_text_file(&root, |path, text| {
            let n = re.find_iter(&text).count();
            if n > 0 {
                let updated = if options.is_regex {
                    re.replace_all(&text, replacement.as_str())
                } else {
                    re.replace_all(&text, regex::NoExpand(&replacement))
                };
                if let Err(e) = fs::write(path, updated.as_bytes()) {
                    failure = Some(format!("Couldn't write {}: {}", path.display(), e));
                    return false;
                }
                count += n;
            }
            true
        });
        match failure {
            Some(e) => Err(e),
            None => Ok(count),
        }
    })
    .await
    .map_err(|e| e.to_string())?
}
