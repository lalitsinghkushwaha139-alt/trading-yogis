import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { parse } from "graphql";
import { useQuery } from "@apollo/client/react";
import { useAuth } from "./auth/AuthContext";
import { getAccessToken } from "./lib/apollo";
import "./zerodha.css";
import { Phase4View } from "./Phase4";

const ME_QUERY = parse("query CurrentUser { me { id email role } apiStatus }");
type MeData = { me: { id: string; email: string; role: string }; apiStatus: string };
type KiteStatus = { connected: boolean; brokerUserId: string | null; brokerUserName: string | null; tokenExpiresAt: string | null; lastSyncedAt: string | null };
type KiteInstrument = { tradingsymbol?: string; exchange?: string; transaction_type?: string; quantity?: number; filled_quantity?: number; average_price?: number; last_price?: number; pnl?: number; m2m?: number; price?: number; product?: string; status?: string; order_id?: string; trade_id?: string; exchange_timestamp?: string; fill_timestamp?: string; order_timestamp?: string };
type KitePayload = { orders?: KiteInstrument[]; trades?: KiteInstrument[]; positions?: { net?: KiteInstrument[]; day?: KiteInstrument[] }; holdings?: KiteInstrument[] };
type KiteSnapshot = { syncedAt: string; data: KitePayload };
const apiBase = (import.meta.env.VITE_API_BASE_URL || "").replace(/\/$/, "");

function isIndianMarketSession() {
  const parts = new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23"
  }).formatToParts(new Date());
  const part = (type: string) => parts.find(item => item.type === type)?.value || "0";
  const weekday = part("weekday");
  const minuteOfDay = Number(part("hour")) * 60 + Number(part("minute"));
  return ["Mon", "Tue", "Wed", "Thu", "Fri"].includes(weekday) && minuteOfDay >= 555 && minuteOfDay <= 930;
}

async function kiteRequest<T>(path: string, method = "GET"): Promise<T> {
  const token = getAccessToken();
  if (!token) throw new Error("Your session has expired. Sign in again.");
  const response = await fetch(apiBase + "/api/brokers/zerodha" + path, {
    method, credentials: "include",
    headers: { Authorization: "Bearer " + token, Accept: "application/json" }
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.detail || payload.message || "Zerodha request failed.");
  return payload as T;
}

function AuthScreen() {
  const { signIn, signUp } = useAuth();
  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(event: FormEvent) {
    event.preventDefault(); setError(""); setBusy(true);
    try { if (mode === "login") await signIn(email, password); else await signUp(email, password); }
    catch (err) { setError(err instanceof Error ? err.message : "Could not sign in."); }
    finally { setBusy(false); }
  }
  return (
    <main className="auth-layout">
      <section className="auth-aside">
        <div className="brand-mark">TY<span>•</span></div><p className="eyebrow">TRADING WORKSPACE · V2</p>
        <h1>Trade with a process.<br /><em>Learn with data.</em></h1>
        <p className="auth-copy">A new foundation for your trading journal, broker connections, performance analytics and AI trade intelligence.</p>
        <div className="auth-feature-list"><span><i /> Secure account access</span><span><i /> Broker-ready architecture</span><span><i /> One workspace for your trading process</span></div>
        <div className="auth-aside-foot">BUILT FOR DISCIPLINED TRADERS</div>
      </section>
      <section className="auth-panel-wrap">
        <form className="auth-panel" onSubmit={submit}>
          <div className="panel-topline"><span>YOUR WORKSPACE</span><span className="version-pill">V2.0 FOUNDATION</span></div>
          <h2>{mode === "login" ? "Welcome back." : "Create your account."}</h2>
          <p className="muted">{mode === "login" ? "Sign in to continue to Trading Yogis." : "Your account will be protected with JWT authentication."}</p>
          <label>Email address</label><input type="email" autoComplete="email" required value={email} onChange={e => setEmail(e.target.value)} placeholder="you@example.com" />
          <label>Password</label><input type="password" autoComplete={mode === "login" ? "current-password" : "new-password"} minLength={10} required value={password} onChange={e => setPassword(e.target.value)} placeholder="At least 10 characters" />
          {error && <div className="form-error" role="alert">{error}</div>}
          <button className="primary-button" disabled={busy}>{busy ? "Please wait…" : mode === "login" ? "Sign in securely" : "Create account"}</button>
          <button className="text-button" type="button" onClick={() => { setMode(mode === "login" ? "register" : "login"); setError(""); }}>{mode === "login" ? "New to Trading Yogis? Create an account" : "Already have an account? Sign in"}</button>
          <div className="security-note"><span className="security-dot" /> JWT-secured API · Refresh token stored in an HttpOnly cookie</div>
        </form>
      </section>
    </main>
  );
}

function InstrumentTable({ title, rows }: { title: string; rows: KiteInstrument[] }) {
  return (
    <section className="kite-table-card">
      <div className="kite-table-heading"><h3>{title}</h3><span>{rows.length} rows</span></div>
      {rows.length === 0 ? <p className="kite-empty">Nothing returned by Zerodha for this section.</p> :
        <div className="kite-table-scroll"><table className="kite-table">
          <thead><tr><th>Instrument</th><th>Side / Product</th><th>Qty</th><th>Avg. price</th><th>LTP</th><th>P&amp;L / Status</th></tr></thead>
          <tbody>{rows.slice(0, 50).map((row, index) => (
            <tr key={row.order_id || row.trade_id || (row.tradingsymbol || "row") + index}>
              <td><strong>{row.tradingsymbol || "—"}</strong><small>{row.exchange || ""}</small></td>
              <td>{row.transaction_type || row.product || "—"}</td><td>{row.filled_quantity ?? row.quantity ?? "—"}</td>
              <td>{row.average_price == null ? "—" : row.average_price.toFixed(2)}</td><td>{row.last_price == null ? "—" : row.last_price.toFixed(2)}</td>
              <td>{row.pnl != null ? <span className={row.pnl >= 0 ? "positive-value" : "negative-value"}>{row.pnl.toFixed(2)}</span> : row.status || "—"}</td>
            </tr>
          ))}</tbody>
        </table></div>}
      {rows.length > 50 && <p className="kite-footnote">Showing first 50 of {rows.length} rows.</p>}
    </section>
  );
}

function ZerodhaPanel({ onDataChange }: { onDataChange: (status: KiteStatus | null, snapshot: KiteSnapshot | null) => void }) {
  const [status, setStatus] = useState<KiteStatus | null>(null);
  const [snapshot, setSnapshot] = useState<KiteSnapshot | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function refreshStatus() {
    const current = await kiteRequest<KiteStatus>("/status");
    setStatus(current);
    let latest: KiteSnapshot | null = null;
    if (current.connected && current.lastSyncedAt) {
      try { latest = await kiteRequest<KiteSnapshot>("/latest"); } catch { /* No saved snapshot yet. */ }
    }
    setSnapshot(latest);
    onDataChange(current, latest);
  }

  useEffect(() => {
    let active = true;
    refreshStatus().catch(err => { if (active) setError(err instanceof Error ? err.message : "Could not check Zerodha status."); });
    const params = new URLSearchParams(window.location.search);
    if (params.get("broker") === "zerodha") {
      if (params.get("connected") === "1") setNotice("Zerodha account connected. Sync your latest trading data.");
      else setError("Zerodha connection was not completed. Start the connection again.");
      window.history.replaceState({}, "", window.location.pathname);
    }
    return () => { active = false; };
  }, []);

  async function connect() {
    setError(""); setNotice(""); setBusy(true);
    try { const response = await kiteRequest<{ loginUrl: string }>("/connect", "POST"); window.location.assign(response.loginUrl); }
    catch (err) { setError(err instanceof Error ? err.message : "Could not start Zerodha login."); setBusy(false); }
  }
  const syncInFlight = useRef(false);
  async function sync(silent = false) {
    if (syncInFlight.current) return;
    syncInFlight.current = true;
    if (!silent) { setError(""); setNotice(""); }
    setBusy(true);
    try {
      const result = await kiteRequest<KiteSnapshot>("/sync", "POST");
      setSnapshot(result);
      await refreshStatus();
      if (!silent) setNotice("Zerodha data synced successfully.");
    } catch (err) {
      if (!silent) setError(err instanceof Error ? err.message : "Could not sync Zerodha data.");
    } finally {
      syncInFlight.current = false;
      setBusy(false);
    }
  }

  useEffect(() => {
    if (!status?.connected) return;
    if (document.visibilityState === "visible" && isIndianMarketSession()) void sync(true);
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible" && isIndianMarketSession()) void sync(true);
    }, 60_000);
    return () => window.clearInterval(timer);
  }, [status?.connected]);
  async function disconnect() {
    setError(""); setNotice(""); setBusy(true);
    try {
      await kiteRequest<{ disconnected: boolean }>("", "DELETE");
      setStatus({ connected: false, brokerUserId: null, brokerUserName: null, tokenExpiresAt: null, lastSyncedAt: null });
      setSnapshot(null); onDataChange({ connected: false, brokerUserId: null, brokerUserName: null, tokenExpiresAt: null, lastSyncedAt: null }, null); setNotice("Zerodha has been disconnected from this workspace.");
    } catch (err) { setError(err instanceof Error ? err.message : "Could not disconnect Zerodha."); }
    finally { setBusy(false); }
  }

  const orders = snapshot?.data.orders || [];
  const trades = snapshot?.data.trades || [];
  const positions = snapshot?.data.positions?.net || [];
  const holdings = snapshot?.data.holdings || [];

  return (
    <section className="zerodha-page">
      <div className="zerodha-hero"><div><span className="eyebrow">PHASE 4 · AUTOMATIC PORTFOLIO SYNC</span><h2>Zerodha trading account</h2><p>Orders, executed trades, positions and holdings sync from Kite Connect. During weekday market hours, the workspace automatically refreshes every 60 seconds while this app is open.</p></div>
        <div className={status?.connected ? "broker-state connected" : "broker-state"}><i />{status?.connected ? "CONNECTED" : "NOT CONNECTED"}</div>
      </div>
      {error && <div className="notice notice-error" role="alert">{error}</div>}
      {notice && <div className="notice">{notice}</div>}
      {!status?.connected ? <div className="kite-connect-card"><div className="kite-connect-mark">Z</div><div className="kite-connect-copy"><h3>Connect your Zerodha account</h3><p>You will be redirected to Zerodha to sign in. Your Kite API secret stays on the server and is never sent to the browser.</p></div><button className="primary-button kite-connect-button" onClick={() => void connect()} disabled={busy}>{busy ? "Opening Zerodha…" : "Connect Zerodha"}</button></div> :
        <>
          <div className="kite-account-row"><div><span className="eyebrow">CONNECTED ACCOUNT</span><strong>{status.brokerUserName || status.brokerUserId}</strong><small>Client ID: {status.brokerUserId}</small></div>
            <div className="kite-actions"><button className="primary-button" onClick={() => void sync()} disabled={busy}>{busy ? "Syncing…" : "Sync now"}</button><button className="outline-button" onClick={() => void disconnect()} disabled={busy}>Disconnect</button></div>
          </div>
          <div className="kite-meta-row"><span>Token expiry: {status.tokenExpiresAt ? new Date(status.tokenExpiresAt).toLocaleString("en-IN") : "—"}</span><span>Last sync: {status.lastSyncedAt ? new Date(status.lastSyncedAt).toLocaleString("en-IN") : "Not synced yet"}</span></div>
          <div className="kite-stats"><article><span>ORDERS TODAY</span><strong>{orders.length}</strong></article><article><span>EXECUTED TRADES</span><strong>{trades.length}</strong></article><article><span>NET POSITIONS</span><strong>{positions.filter(p => (p.quantity || 0) !== 0).length}</strong></article><article><span>HOLDINGS</span><strong>{holdings.length}</strong></article></div>
          {!snapshot && <div className="kite-table-card"><p className="kite-empty">Connected. Select “Sync live data” to fetch your latest account data.</p></div>}
          {snapshot && <>
            <InstrumentTable title="Net positions" rows={positions.filter(row => (row.quantity || 0) !== 0)} />
            <InstrumentTable title="Executed trades" rows={trades} /><InstrumentTable title="Orders today" rows={orders} /><InstrumentTable title="Holdings" rows={holdings} />
            <p className="kite-footnote">Last sync: {new Date(snapshot.syncedAt).toLocaleString("en-IN")}. Automatic portfolio refresh runs every 60 seconds during weekday market hours. Tick-by-tick quotes require paid Kite Connect market-data access.</p>
          </>}
        </>}
      <div className="kite-disclaimer">Read-only broker connection · No order placement · No manual journal rows are created from this screen.</div>
    </section>
  );
}

function Workspace() {
  const { user, signOut } = useAuth();
  const [active, setActive] = useState("Overview");
  const [kiteStatus, setKiteStatus] = useState<KiteStatus | null>(null);
  const [kiteSnapshot, setKiteSnapshot] = useState<KiteSnapshot | null>(null);
  const handleKiteDataChange = useCallback((nextStatus: KiteStatus | null, nextSnapshot: KiteSnapshot | null) => {
    setKiteStatus(nextStatus);
    setKiteSnapshot(nextSnapshot);
  }, []);
  const { data, loading, error } = useQuery<MeData>(ME_QUERY, { skip: !user, fetchPolicy: "network-only" });
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("broker") === "zerodha") setActive("Zerodha");
  }, []);
  if (!user) return <AuthScreen />;
  const displayedUser = data?.me || user;
  const menu = ["Overview", "Trade Journal", "Zerodha", "Analytics", "AI Analyst", "Alerts"];
  return (
    <main className="workspace">
      <aside className="sidebar"><div className="sidebar-brand"><div className="brand-mark small">TY<span>•</span></div><div><strong>TRADING YOGIS</strong><small>V2 WORKSPACE</small></div></div><div className="nav-caption">WORKSPACE</div>
        <nav>{menu.map((item, index) => <button key={item} className={active === item ? "nav-item active" : "nav-item"} onClick={() => setActive(item)}><span className="nav-icon">{["◫","▤","⌁","◌","✧","!"][index]}</span>{item}</button>)}</nav>
        <div className="sidebar-bottom"><div className="account-avatar">{displayedUser.email.slice(0, 1).toUpperCase()}</div><div className="account-text"><strong>{displayedUser.email}</strong><small>{displayedUser.role}</small></div><button className="logout-button" onClick={() => void signOut()} title="Sign out">↗</button></div>
      </aside>
      <section className="main-area">
        <header className="topbar"><div><span className="eyebrow">TRADING YOGIS / V2</span><h1>{active}</h1></div><div className="topbar-right"><span className="status-chip"><i /> {kiteStatus?.connected ? "ZERODHA CONNECTED" : "V2 WORKSPACE"}</span><button className="outline-button" onClick={() => void signOut()}>Sign out</button></div></header>
        {loading && <div className="notice">Verifying your session with GraphQL…</div>}{error && <div className="notice notice-error">GraphQL check failed: {error.message}</div>}
        <div className={active === "Zerodha" ? "" : "phase4-hidden"}>
          <ZerodhaPanel onDataChange={handleKiteDataChange} />
        </div>
        <Phase4View active={active} userId={user.id} status={kiteStatus} snapshot={kiteSnapshot} />
      </section>
    </main>
  );
}

export default function App() {
  const { ready, user } = useAuth();
  if (!ready) return <div className="boot-screen"><div className="brand-mark">TY<span>•</span></div><p>Restoring your secure session…</p></div>;
  return <Workspace key={user?.id || "signed-out"} />;
}
