import React, { useEffect, useRef, useState } from "react";
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  FolderOpen,
  MonitorSmartphone,
  Radio,
  RefreshCw,
  ShieldCheck,
  Send,
} from "lucide-react";
import type { TransferState } from "./transfer-contracts.js";
function bytes(n: number) {
  return n < 1024
    ? `${n} B`
    : n < 1024 ** 2
      ? `${(n / 1024).toFixed(1)} KiB`
      : n < 1024 ** 3
        ? `${(n / 1024 ** 2).toFixed(1)} MiB`
        : `${(n / 1024 ** 3).toFixed(2)} GiB`;
}
export function TransferPanel() {
  const [state, setState] = useState<TransferState | null>(null),
    [error, setError] = useState(""),
    [address, setAddress] = useState(""),
    [text, setText] = useState(""),
    [recipient, setRecipient] = useState(""),
    [pending, setPending] = useState<string[]>([]),
    [notice, setNotice] = useState("");
  useEffect(() => {
    let active = true;
    const load = () =>
      void window.transfers
        .state()
        .then((s) => {
          if (active) setState(s);
        })
        .catch((e) => {
          if (active) setError(e.message);
        });
    load();
    const timer = setInterval(load, 600);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, []);
  const running = useRef(new Set<string>());
  async function run(key: string, action: () => Promise<unknown>) {
    if (running.current.has(key)) return;
    running.current.add(key);
    setPending((p) => [...p, key]);
    setError("");
    try {
      await action();
      setState(await window.transfers.state());
    } catch (e) {
      setError(e instanceof Error ? e.message : "Transfer failed.");
    } finally {
      running.current.delete(key);
      setPending((p) => p.filter((k) => k !== key));
    }
  }
  const busy = (key: string) => pending.includes(key);
  return (
    <div className="transfer-page">
      <header>
        <div>
          <span className="eyebrow">LOCAL TRANSFER</span>
          <h1>Your files. Next device.</h1>
          <p>Send directly over your Wi-Fi or wired LAN.</p>
        </div>
        <button
          className={state?.enabled ? "" : "primary"}
          disabled={!state || busy("enable")}
          onClick={() =>
            void run("enable", () => window.transfers.enable(!state?.enabled))
          }
        >
          <Radio size={18} aria-hidden="true" />
          {state?.enabled ? "Turn transfers off" : "Enable transfers"}
        </button>
      </header>
      {error && (
        <p role="alert" className="error transfer-error">
          {error}
        </p>
      )}
      <section className="transfer-local" aria-label="This device">
        <div className="device-mark">
          <MonitorSmartphone size={26} aria-hidden="true" />
        </div>
        <div>
          <h2>{state?.device.name ?? "This Windows PC"}</h2>
          <p role="status">
            {state?.notice ?? "Loading local transfer settings..."}
          </p>
          {state?.enabled && (
            <div className="addresses">
              {state.addresses.map((a) => (
                <code key={a}>{a}</code>
              ))}
            </div>
          )}
        </div>
      </section>
      <div className="transfer-columns">
        <section className="transfer-card" aria-label="Devices">
          <div className="section-title">
            <h2>Devices</h2>
            <button
              disabled={!state?.enabled}
              onClick={() =>
                void run("discover", () => window.transfers.discover())
              }
            >
              <RefreshCw size={16} aria-hidden="true" />
              Discover
            </button>
          </div>
          <p className="helper">
            Keep File Hub open on both devices on the same private network.
          </p>
          {!state?.peers.length && !state?.nearby.length && (
            <div className="transfer-empty">
              <MonitorSmartphone size={32} aria-hidden="true" />
              <h3>
                {state?.enabled
                  ? "Looking for your devices"
                  : "Ready when you are"}
              </h3>
              <p>
                {state?.enabled
                  ? "No devices found yet. You can also connect using the address shown on the other device."
                  : "Enable transfers to find and pair a device."}
              </p>
            </div>
          )}
          {state?.peers.map((d) => (
            <article className="device-row" key={d.fingerprint}>
              <ShieldCheck size={22} aria-hidden="true" />
              <div>
                <h3>{d.name}</h3>
                <small>Paired / {d.fingerprint.slice(0, 12)}</small>
                <div className="transfer-actions">
                  <button
                    className="primary"
                    disabled={!state.enabled || busy("files" + d.fingerprint)}
                    onClick={() =>
                      void run("files" + d.fingerprint, () =>
                        window.transfers.files(d.fingerprint),
                      )
                    }
                  >
                    <ArrowUpFromLine size={16} aria-hidden="true" />
                    Send files
                  </button>
                  <button onClick={() => setRecipient(d.fingerprint)}>
                    Send text
                  </button>
                  <button
                    onClick={() =>
                      void run("forget", () =>
                        window.transfers.forget(d.fingerprint),
                      )
                    }
                  >
                    Forget
                  </button>
                </div>
              </div>
            </article>
          ))}
          {state?.nearby
            .filter(
              (d) => !state.peers.some((p) => p.fingerprint === d.fingerprint),
            )
            .map((d) => (
              <article className="device-row" key={d.fingerprint}>
                <MonitorSmartphone size={22} aria-hidden="true" />
                <div>
                  <h3>{d.name}</h3>
                  <small>Not paired / {d.host}</small>
                </div>
                <button
                  disabled={
                    busy(d.fingerprint) ||
                    !!state.pairs.find(
                      (p) => p.device.fingerprint === d.fingerprint,
                    )
                  }
                  onClick={() =>
                    void run(d.fingerprint, () =>
                      window.transfers.pair(d.fingerprint),
                    )
                  }
                >
                  Pair
                </button>
              </article>
            ))}
          <form
            className="manual-connect"
            onSubmit={(e) => {
              e.preventDefault();
              void run("connect", () => window.transfers.connect(address));
            }}
          >
            <label>
              Connect by address
              <input
                autoComplete="off"
                spellCheck={false}
                value={address}
                maxLength={80}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="192.168.1.5:53375"
              />
            </label>
            <button
              disabled={!state?.enabled || !address.trim() || busy("connect")}
            >
              Connect
            </button>
          </form>
        </section>
        <section
          className="transfer-card receive-card"
          aria-label="Receive settings"
        >
          <div className="section-title">
            <h2>Receive here</h2>
            <FolderOpen size={22} aria-hidden="true" />
          </div>
          <p className="receive-path">
            {state?.destination ?? "Choose a folder before accepting files."}
          </p>
          <button
            disabled={!state}
            onClick={() =>
              void run("destination", () => window.transfers.destination())
            }
          >
            <FolderOpen size={17} aria-hidden="true" />
            Choose receive folder
          </button>
          <div className="transfer-assurance">
            <ShieldCheck size={20} aria-hidden="true" />
            <p>
              Approve each transfer. Files are encrypted in transit and checked
              with SHA-256. Existing files are never overwritten.
            </p>
          </div>
          <p className="helper">
            Up to 100 files / 8 GiB per file / 20 GiB per batch. Keep both apps
            open. Windows Firewall may ask you to allow access on private
            networks.
          </p>
        </section>
      </div>
      {!!state?.pairs.length && (
        <section
          className="transfer-card pair-reviews"
          aria-label="Pairing requests"
        >
          <h2>Compare codes on both devices</h2>
          <p>
            Confirm only when the device name and all three groups match. Reject
            unexpected requests.
          </p>
          {state.pairs.map((p) => (
            <article className="pair-review" key={p.id}>
              <div>
                <h3>{p.device.name}</h3>
                <code className="pair-code">{p.code}</code>
                <p>
                  {p.approved
                    ? "Code confirmed here. Waiting for the other device..."
                    : "Check this code on the other device."}
                </p>
              </div>
              <div className="transfer-actions">
                <button
                  className="primary"
                  disabled={p.approved || busy(p.id)}
                  onClick={() =>
                    void run(p.id, () =>
                      window.transfers.confirmPair(p.id, true),
                    )
                  }
                >
                  Codes match
                </button>
                <button
                  onClick={() =>
                    void run("reject" + p.id, () =>
                      window.transfers.confirmPair(p.id, false),
                    )
                  }
                >
                  Reject pairing
                </button>
              </div>
            </article>
          ))}
        </section>
      )}
      {recipient && (
        <section className="transfer-card" aria-label="Send text">
          <h2>Send text or a link</h2>
          <p>
            To {state?.peers.find((p) => p.fingerprint === recipient)?.name}
          </p>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void run("text", async () => {
                await window.transfers.text(recipient, text);
                setText("");
                setRecipient("");
              });
            }}
          >
            <label>
              Text or URL
              <textarea
                value={text}
                maxLength={32768}
                onChange={(e) => setText(e.target.value)}
                rows={4}
              />
            </label>
            <div className="transfer-actions">
              <button
                className="primary"
                disabled={!text.trim() || busy("text")}
              >
                <Send size={16} aria-hidden="true" />
                Send text
              </button>
              <button type="button" onClick={() => setRecipient("")}>
                Cancel
              </button>
            </div>
          </form>
        </section>
      )}
      <section className="transfer-card" aria-label="Transfer activity">
        <div className="section-title">
          <h2>Transfer activity</h2>
          <span className="helper">Recent 100 / stored on this device</span>
        </div>
        {!state?.jobs.length ? (
          <div className="activity-empty">
            <ArrowDownToLine size={23} aria-hidden="true" />
            <p>Your transfers will appear here.</p>
          </div>
        ) : (
          state.jobs.map((j) => {
            const active = ["waiting", "ready", "transferring"].includes(
              j.status,
            );
            const total = j.total;
            const percent = total
              ? Math.min(100, Math.floor((j.bytes / total) * 100))
              : 0;
            return (
              <article className="transfer-job" key={j.id}>
                <div className="job-heading">
                  <h3>
                    {j.direction === "in" ? "From" : "To"} {j.peer}
                  </h3>
                  <span>
                    {j.status === "complete"
                      ? "Verified & complete"
                      : j.status === "waiting"
                        ? j.direction === "in"
                          ? "Needs your approval"
                          : "Preparing / waiting for approval"
                        : j.status}
                  </span>
                </div>
                <p>
                  {j.offer.files.length
                    ? `${j.offer.files.length} file(s) / ${bytes(total)}`
                    : j.offer.text !== undefined
                      ? "Text / URL"
                      : "Preparing files / SHA-256"}{" "}
                  / {new Date(j.date).toLocaleString()}
                </p>
                {!!j.offer.files.length && (
                  <ul className="offered-files">
                    {j.offer.files.map((f) => (
                      <li key={f.name}>
                        {f.name} <small>{bytes(f.size)}</small>
                      </li>
                    ))}
                  </ul>
                )}
                {j.offer.text !== undefined && (
                  <pre className="shared-text">{j.offer.text}</pre>
                )}
                {active && total > 0 && (
                  <div>
                    <progress
                      aria-label="Transfer progress"
                      value={Math.min(j.bytes, total)}
                      max={total}
                    />
                    <small>
                      {bytes(j.bytes)} / {bytes(total)} / {percent}%
                    </small>
                  </div>
                )}
                {j.error && <p className="error">{j.error}</p>}
                {!!j.saved?.length && (
                  <p className="helper">
                    Saved {j.saved.length} verified file(s).{" "}
                    {j.status !== "complete"
                      ? "Completed files are kept if the remaining batch fails."
                      : ""}
                  </p>
                )}
                <div className="transfer-actions">
                  {j.direction === "in" && j.status === "waiting" && (
                    <>
                      <button
                        className="primary"
                        disabled={busy(j.id)}
                        onClick={() =>
                          void run(j.id, () =>
                            window.transfers.approve(j.id, true),
                          )
                        }
                      >
                        Accept {j.offer.files.length ? "files" : "text"}
                      </button>
                      <button
                        onClick={() =>
                          void run(j.id, () =>
                            window.transfers.approve(j.id, false),
                          )
                        }
                      >
                        Decline
                      </button>
                    </>
                  )}
                  {active && (
                    <button
                      onClick={() =>
                        void run("cancel" + j.id, () =>
                          window.transfers.cancel(j.id),
                        )
                      }
                    >
                      Cancel transfer
                    </button>
                  )}
                  {j.direction === "out" &&
                    !active &&
                    j.status !== "complete" && (
                      <button
                        onClick={() =>
                          void run("retry" + j.id, () =>
                            window.transfers.retry(j.id),
                          )
                        }
                      >
                        Retry transfer
                      </button>
                    )}
                  {j.direction === "in" &&
                    j.status === "complete" &&
                    j.offer.text !== undefined &&
                    j.offer.text !== "[Text not retained in history]" && (
                      <button
                        onClick={() =>
                          void run("copy", async () => {
                            await window.transfers.copyText(j.id);
                            setNotice("Text copied to clipboard.");
                          })
                        }
                      >
                        Copy received text
                      </button>
                    )}
                </div>
              </article>
            );
          })
        )}
      </section>
      <p role="status" className="helper">
        {notice}
      </p>
    </div>
  );
}
