//! Incremental Cortex vault index: parse, index, watch, serve.
//!
//! The vault on disk is the truth; this module keeps a disposable SQLite
//! mirror of its metadata beside it so the UI can ask small questions
//! instead of reloading the corpus.

pub mod api;
pub mod index;
pub mod parser;
pub mod queries;
pub mod scanner;
pub mod schema;
pub mod watcher;

#[cfg(test)]
mod index_tests;
#[cfg(test)]
mod parser_tests;
#[cfg(test)]
mod queries_tests;
#[cfg(test)]
mod real_vault_tests;
#[cfg(test)]
mod scanner_tests;
#[cfg(test)]
mod schema_tests;

/// Every failure that can leave this module.
#[derive(Debug)]
pub enum VaultError {
    Io(std::io::Error),
    Db(rusqlite::Error),
    NotFound(String),
}

impl std::fmt::Display for VaultError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            VaultError::Io(e) => write!(f, "vault io: {e}"),
            VaultError::Db(e) => write!(f, "vault index: {e}"),
            VaultError::NotFound(what) => write!(f, "not found: {what}"),
        }
    }
}

impl std::error::Error for VaultError {}

impl From<std::io::Error> for VaultError {
    fn from(e: std::io::Error) -> Self {
        VaultError::Io(e)
    }
}

impl From<rusqlite::Error> for VaultError {
    fn from(e: rusqlite::Error) -> Self {
        VaultError::Db(e)
    }
}

/// Tauri commands return strings; this is the single conversion point.
impl From<VaultError> for String {
    fn from(e: VaultError) -> Self {
        e.to_string()
    }
}
