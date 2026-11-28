mod fs_ops;
mod git;
mod pty;
mod search;
mod watcher;

/// Path passed on the command line (`neoide.exe C:\code\project`), if any.
#[tauri::command]
fn startup_path() -> Option<String> {
    std::env::args()
        .skip(1)
        .find(|a| !a.starts_with('-'))
        .and_then(|a| std::fs::canonicalize(&a).ok())
        .map(|p| fs_ops::clean_path(&p))
}

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(pty::PtyState::default())
        .manage(watcher::WatchState::default())
        .invoke_handler(tauri::generate_handler![
            startup_path,
            fs_ops::read_dir,
            fs_ops::read_file,
            fs_ops::write_file,
            fs_ops::create_file,
            fs_ops::create_dir,
            fs_ops::rename_path,
            fs_ops::delete_path,
            fs_ops::path_exists,
            fs_ops::list_files,
            fs_ops::reveal_in_explorer,
            search::search_in_files,
            search::replace_in_files,
            pty::list_shells,
            pty::pty_spawn,
            pty::pty_write,
            pty::pty_resize,
            pty::pty_kill,
            git::git_status,
            git::git_show_head,
            git::git_stage,
            git::git_unstage,
            git::git_discard,
            git::git_commit,
            git::git_init,
            git::git_branches,
            git::git_checkout,
            git::git_pull,
            git::git_push,
            watcher::watch_root,
        ])
        .run(tauri::generate_context!())
        .expect("error while running NeoIDE");
}
