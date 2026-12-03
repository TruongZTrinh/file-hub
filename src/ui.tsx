import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  FolderOpen,
  RefreshCw,
  Fingerprint,
  Undo2,
  SunMoon,
  Files,
} from "lucide-react";
import type { FileState, RenamePlan, FileKind } from "./contracts.js";
import "./style.css";
import { TransferPanel } from "./transfer-ui.js";
const empty: FileState = {
  root: null,
  files: [],
  notice: "Connect a folder to start.",
  busy: false,
  undoCount: 0,
};
function FileHub() {
  const [view, setView] = useState<"transfer" | "files">("transfer");
  const [state, setState] = useState(empty),
    [error, setError] = useState(""),
    [query, setQuery] = useState(""),
    [kind, setKind] = useState("All"),
    [selected, setSelected] = useState<string[]>([]),
    [mode, setMode] = useState<"normalize" | "number">("normalize"),
    [prefix, setPrefix] = useState("File"),
    [plan, setPlan] = useState<RenamePlan | null>(null),
    [working, setWorking] = useState(false),
    [duplicates, setDuplicates] = useState(false),
    [dark, setDark] = useState(
      localStorage.getItem("file-hub-theme") === "dark",
    );
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? "dark" : "light";
    localStorage.setItem("file-hub-theme", dark ? "dark" : "light");
  }, [dark]);
  useEffect(() => {
    let active = true;
    const refresh = () =>
      void window.files
        .state()
        .then((s) => {
          if (active) setState(s);
        })
        .catch(() => {});
    refresh();
    const timer = setInterval(refresh, 700);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, []);
  async function run(action: () => Promise<FileState>) {
    setWorking(true);
    setError("");
    try {
      const next = await action();
      setState(next);
      if (!next.operationCancelled) {
        setPlan(null);
        setSelected([]);
      }
    } catch (e) {
      setError(String(e instanceof Error ? e.message : e));
    } finally {
      setWorking(false);
    }
  }
  const busy = working || state.busy;
  const hashes = new Map<string, number>();
  for (const file of state.files)
    if (file.digest)
      hashes.set(file.digest, (hashes.get(file.digest) ?? 0) + 1);
  const shown = state.files.filter(
    (f) =>
      (kind === "All" || f.kind === kind) &&
      f.id.toLowerCase().includes(query.toLowerCase()) &&
      (!duplicates || (!!f.digest && hashes.get(f.digest)! > 1)),
  );
  return (
    <div className="app">
      <a className="skip" href="#main">
        Skip to main content
      </a>
      <aside className="rail">
        <div className="brand">
          <Files aria-hidden="true" />
          <strong>File Hub</strong>
        </div>
        <p>Make room for what’s next.</p>
        <nav aria-label="File views">
          <button
            className={view === "transfer" ? "active" : ""}
            onClick={() => setView("transfer")}
          >
            Transfer
          </button>
          <button
            className={view === "files" && !duplicates ? "active" : ""}
            onClick={() => {
              setView("files");
              setDuplicates(false);
            }}
          >
            Connected files
          </button>
          <button
            className={view === "files" && duplicates ? "active" : ""}
            onClick={() => {
              setView("files");
              setDuplicates(true);
            }}
          >
            Verified duplicates
          </button>
        </nav>
        <div className="rail-bottom">
          <small>Developed by TPT</small>
          <button onClick={() => setDark(!dark)}>
            <SunMoon size={18} aria-hidden="true" /> Switch appearance
          </button>
        </div>
      </aside>
      <main id="main">
        {view === "transfer" ? (
          <TransferPanel />
        ) : (
          <>
            <header>
              <div>
                <h1>Files, in good order.</h1>
                <p>Review every change before it happens.</p>
              </div>
              <button
                className="primary"
                disabled={busy}
                onClick={() => void run(() => window.files.choose())}
              >
                <FolderOpen size={18} aria-hidden="true" />
                Connect folder
              </button>
            </header>
            <section className="source" aria-label="Connected folder">
              <div>
                <span>Connected folder</span>
                <strong>{state.root ?? "No folder connected"}</strong>
                <small>
                  {state.scannedAt
                    ? `Last indexed ${new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(new Date(state.scannedAt))}`
                    : "Folder access starts with your selection."}
                </small>
              </div>
              <div className="actions">
                <button
                  disabled={!state.root || busy}
                  onClick={() => void run(() => window.files.scan())}
                >
                  <RefreshCw size={17} aria-hidden="true" />
                  Rescan
                </button>
                <button
                  disabled={!state.files.length || busy}
                  onClick={() => void run(() => window.files.hash())}
                >
                  <Fingerprint size={17} aria-hidden="true" />
                  Find duplicates
                </button>
                <button
                  disabled={!state.undoCount || busy}
                  onClick={() => void run(() => window.files.undo())}
                >
                  <Undo2 size={17} aria-hidden="true" />
                  Undo last batch
                </button>
                {busy && (
                  <button onClick={() => void window.files.cancel()}>
                    Cancel operation
                  </button>
                )}
              </div>
            </section>
            <p role="status" className="notice">
              {state.notice}
            </p>
            {error && (
              <p role="alert" className="error">
                {error}
              </p>
            )}
            <div className="workspace">
              <section className="library" aria-label="Indexed files">
                <div className="filters">
                  <label>
                    Find a file
                    <input
                      type="search"
                      placeholder="Search filenames…"
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                    />
                  </label>
                  <label>
                    File type
                    <select
                      value={kind}
                      onChange={(e) => setKind(e.target.value)}
                    >
                      {(
                        [
                          "All",
                          "Images",
                          "Video",
                          "Documents",
                          "Archives",
                          "Other",
                        ] as (FileKind | "All")[]
                      ).map((k) => (
                        <option key={k}>{k}</option>
                      ))}
                    </select>
                  </label>
                </div>
                <div className="list-head">
                  <h2>
                    {duplicates ? "Verified duplicates" : "Indexed files"}
                  </h2>
                  <span>{shown.length} shown</span>
                </div>
                {!!shown.length && (
                  <label className="select-all">
                    <input
                      type="checkbox"
                      checked={shown
                        .slice(0, 500)
                        .every((f) => selected.includes(f.id))}
                      onChange={(e) => {
                        setSelected(
                          e.target.checked
                            ? shown.slice(0, 500).map((f) => f.id)
                            : [],
                        );
                        setPlan(null);
                      }}
                    />
                    Select shown (up to 500)
                  </label>
                )}
                <div className="file-list">
                  {shown.slice(0, 1000).map((file) => (
                    <label className="file-row" key={file.id}>
                      <input
                        type="checkbox"
                        aria-label={`Select ${file.id}`}
                        checked={selected.includes(file.id)}
                        onChange={(e) => {
                          setSelected((previous) =>
                            e.target.checked
                              ? [...previous, file.id].slice(0, 500)
                              : previous.filter((v) => v !== file.id),
                          );
                          setPlan(null);
                        }}
                      />
                      <span>
                        <strong>{file.name}</strong>
                        <small>{file.id}</small>
                      </span>
                      <span className="file-meta">
                        {new Intl.NumberFormat(undefined, {
                          style: "unit",
                          unit: "kilobyte",
                          maximumFractionDigits: 1,
                        }).format(file.bytes / 1000)}
                        <small>
                          {file.kind}
                          {file.digest && hashes.get(file.digest)! > 1
                            ? " · SHA-256 match"
                            : ""}
                        </small>
                      </span>
                    </label>
                  ))}
                </div>
                {!shown.length && (
                  <div className="empty">
                    <FolderOpen size={40} aria-hidden="true" />
                    <h3>
                      {!state.root
                        ? "Start with one folder"
                        : duplicates
                          ? "No verified duplicate files"
                          : "No matching files"}
                    </h3>
                    <p>
                      {!state.root
                        ? "Connect Downloads or a working folder. Your originals stay in place until you approve a change."
                        : duplicates
                          ? "Run Find duplicates to compare same-size files by content. Files above 500 MB are skipped."
                          : "Try another search or rescan the connected folder."}
                    </p>
                  </div>
                )}
                {shown.length > 1000 && (
                  <p className="notice">
                    Showing the first 1,000 matches. Refine your search to reach
                    other files.
                  </p>
                )}
              </section>
              <aside className="inspector" aria-label="Rename inspector">
                <h2>Prepare a rename</h2>
                <p>{selected.length} files selected</p>
                <label>
                  Rename method
                  <select
                    value={mode}
                    onChange={(e) => {
                      setMode(e.target.value as typeof mode);
                      setPlan(null);
                    }}
                  >
                    <option value="normalize">Normalize filenames</option>
                    <option value="number">Number in path order</option>
                  </select>
                </label>
                {mode === "number" && (
                  <label>
                    Filename prefix
                    <input
                      maxLength={64}
                      value={prefix}
                      onChange={(e) => {
                        setPrefix(e.target.value);
                        setPlan(null);
                      }}
                    />
                  </label>
                )}
                <button
                  className="primary"
                  disabled={!selected.length || busy}
                  onClick={() => {
                    setError("");
                    void window.files
                      .preview(selected, mode, prefix)
                      .then(setPlan)
                      .catch((e) => setError(String(e.message)));
                  }}
                >
                  Preview changes
                </button>
                <p className="helper">
                  Normalization fixes spacing and unsafe characters. Existing
                  destinations and changed files are left untouched.
                </p>
                {plan && (
                  <section aria-label="Rename preview">
                    <h3>Review the filenames</h3>
                    <div className="preview">
                      {plan.changes.map((change) => (
                        <div key={change.from}>
                          <small>{change.from}</small>
                          <strong>{change.to}</strong>
                          {change.conflict && (
                            <span className="error">{change.conflict}</span>
                          )}
                        </div>
                      ))}
                    </div>
                    <button
                      disabled={busy || !plan.changes.some((c) => !c.conflict)}
                      onClick={() =>
                        void run(() => window.files.apply(plan.id))
                      }
                    >
                      Apply reviewed renames
                    </button>
                  </section>
                )}
              </aside>
            </div>
            <footer>Independent by design. Powerful together.</footer>
          </>
        )}
      </main>
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<FileHub />);
