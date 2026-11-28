use notify::{RecommendedWatcher, RecursiveMode, Watcher};
use serde::Serialize;
use std::collections::BTreeSet;
use std::path::Path;
use std::sync::mpsc;
use std::sync::Mutex;
use std::time::Duration;
use tauri::{AppHandle, Emitter, State};

#[derive(Default)]
pub struct WatchState {
    watcher: Mutex<Option<RecommendedWatcher>>,
}

#[derive(Serialize, Clone)]
struct FsChange {
    /// Folders whose listing changed.
    dirs: Vec<String>,
    /// Files whose contents changed.
    files: Vec<String>,
    /// Whether anything inside `.git` moved (branch, index, commits).
    git: bool,
}

/// Watches the open folder and emits batched `fs-changed` events.
#[tauri::command]
pub fn watch_root(app: AppHandle, state: State<WatchState>, root: String) -> Result<(), String> {
    let (tx, rx) = mpsc::channel::<notify::Event>();
    let mut watcher = notify::recommended_watcher(move |res: notify::Result<notify::Event>| {
        if let Ok(ev) = res {
            let _ = tx.send(ev);
        }
    })
    .map_err(|e| e.to_string())?;
    watcher.watch(Path::new(&root), RecursiveMode::Recursive).map_err(|e| e.to_string())?;

    std::thread::spawn(move || {
        // The channel closes when the watcher is replaced, which ends this thread.
        while let Ok(first) = rx.recv() {
            let mut batch = vec![first];
            while let Ok(ev) = rx.recv_timeout(Duration::from_millis(250)) {
                batch.push(ev);
            }
            let mut dirs = BTreeSet::new();
            let mut files = BTreeSet::new();
            let mut git = false;
            for ev in batch {
                for p in ev.paths {
                    let s = crate::fs_ops::clean_path(&p);
                    if s.contains(r"\.git\") || s.ends_with(r"\.git") {
                        git = true;
                        continue;
                    }
                    if let Some(parent) = p.parent() {
                        dirs.insert(crate::fs_ops::clean_path(parent));
                    }
                    files.insert(s);
                }
            }
            let _ = app.emit(
                "fs-changed",
                FsChange { dirs: dirs.into_iter().collect(), files: files.into_iter().collect(), git },
            );
        }
    });

    *state.watcher.lock().map_err(|e| e.to_string())? = Some(watcher);
    Ok(())
}
