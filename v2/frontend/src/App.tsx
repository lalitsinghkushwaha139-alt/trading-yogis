import { useEffect, useState, type FormEvent } from "react";
import { parse } from "graphql";
import { useQuery } from "@apollo/client/react";
import { useAuth } from "./auth/AuthContext";
import { getAccessToken } from "./lib/apollo";
import "./zerodha.css";

const ME_QUERY = parse("query CurrentUser { me { id email role } apiStatus }");
type MeData = { me: { id: string; email: string; role: string }; apiStatus: string };
type KiteStatus = { connected: boolean; brokerUserId: string | null; brokerUserName: string | null; tokenExpiresAt: string | null; lastSyncedAt: string | null };
type KiteInstrument = { tradingsymbol?: string; exchange?: string; transaction_type?: string; quantity?: number; filled_quantity?: number; average_price?: number; last_price?: number; pnl?: number; product?: string; status?: string; order_id?: string; trade_id?: string };
type KitePayload = { orders?: KiteInstrument[]; trades?: KiteInstrument[]; positions?: { net?: KiteInstrument[]; day?: KiteInstrument[] }; holdings?: KiteInstrument[] };
type KiteSnapshot = { syncedAt: string; data: KitePayload };
const apiBase = (import.meta.env.VITE_API_BASE_URL || "").replace(/\/$/, "");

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
  const { signIn, signUp, requestPasswordReset, resetPassword } = useAuth();
  type AuthMode = "login" | "register" | "forgot" | "reset";
  const [resetToken] = useState(() => new URLSearchParams(window.location.search).get("resetToken") || "");
  const [mode, setMode] = useState<AuthMode>(() =>
    new URLSearchParams(window.location.search).has("resetToken") ? "reset" : "login"
  );
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  function changeMode(next: AuthMode) {
    if (next !== "reset" && new URLSearchParams(window.location.search).has("resetToken")) {
      window.history.replaceState({}, "", window.location.pathname);
    }
    setMode(next); setError(""); setNotice(""); setPassword(""); setConfirmPassword("");
  }

  async function submit(event: FormEvent) {
    event.preventDefault(); setError(""); setNotice(""); setBusy(true);
    try {
      if (mode === "login") await signIn(email, password);
      else if (mode === "register") await signUp(email, password);
      else if (mode === "forgot") {
        await requestPasswordReset(email);
        setNotice("If an account exists for this email, a password reset link has been sent. Check your inbox and spam folder.");
      } else {
        if (!resetToken) throw new Error("This reset link is missing or invalid. Request a new one.");
        if (password !== confirmPassword) throw new Error("The new passwords do not match.");
        await resetPassword(resetToken, password);
        setNotice("Password updated successfully. Sign in with your new password.");
        setPassword(""); setConfirmPassword("");
        window.history.replaceState({}, "", window.location.pathname);
        setMode("login");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not complete the request.");
    } finally { setBusy(false); }
  }

  const heading = mode === "login" ? "Welcome back."
    : mode === "register" ? "Create your account."
    : mode === "forgot" ? "Reset your password."
    : "Choose a new password.";
  const description = mode === "login" ? "Sign in to continue to Trading Yogis."
    : mode === "register" ? "Your account will be protected with JWT authentication."
    : mode === "forgot" ? "Enter your registered email and we’ll send you a secure reset link."
    : "Create a new password for your Trading Yogis V2 account.";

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
          <h2>{heading}</h2><p className="muted">{description}</p>
          {(mode === "login" || mode === "register" || mode === "forgot") && <>
            <label>Email address</label><input type="email" autoComplete="email" required value={email} onChange={e => setEmail(e.target.value)} placeholder="you@example.com" />
          </>}
          {(mode === "login" || mode === "register" || mode === "reset") && <>
            <label>{mode === "reset" ? "New password" : "Password"}</label>
            <input type="password" autoComplete={mode === "login" ? "current-password" : "new-password"} minLength={10} maxLength={72} required value={password} onChange={e => setPassword(e.target.value)} placeholder="At least 10 characters" />
          </>}
          {mode === "reset" && <>
            <label>Confirm new password</label><input type="password" autoComplete="new-password" minLength={10} maxLength={72} required value={confirmPassword} onChange={e => setConfirmPassword(e.target.value)} placeholder="Enter the new password again" />
          </>}
          {error && <div className="form-error" role="alert">{error}</div>}
          {notice && <div className="notice" role="status">{notice}</div>}
          <button className="primary-button" disabled={busy}>{busy ? "Please wait…" : mode === "login" ? "Sign in securely" : mode === "register" ? "Create account" : mode === "forgot" ? "Send reset link" : "Update password"}</button>
          {mode === "login" && <>
            <button className="text-button" type="button" onClick={() => changeMode("forgot")}>Forgot password?</button>
            <button className="text-button" type="button" onClick={() => changeMode("register")}>New to Trading Yogis? Create an account</button>
          </>}
          {mode === "register" && <button className="text-button" type="button" onClick={() => changeMode("login")}>Already have an account? Sign in</button>}
          {(mode === "forgot" || mode === "reset") && <button className="text-button" type="button" onClick={() => changeMode("login")}>Back to sign in</button>}
          <div className="security-note"><span className="security-dot" /> Secure account access · Single-use email reset link</div>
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

function ZerodhaPanel() {
  const [status, setStatus] = useState<KiteStatus | null>(null);
  const [snapshot, setSnapshot] = useState<KiteSnapshot | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function refreshStatus() {
    const current = await kiteRequest<KiteStatus>("/status");
    setStatus(current);
    if (current.connected && current.lastSyncedAt) {
      try { setSnapshot(await kiteRequest<KiteSnapshot>("/latest")); } catch { /* No saved snapshot yet. */ }
    }
  }

  useEffect(() => {
    let active = true;
    kiteRequest<KiteStatus>("/status").then(async current => {
      if (!active) return;
      setStatus(current);
      if (current.connected && current.lastSyncedAt) {
        try { const latest = await kiteRequest<KiteSnapshot>("/latest"); if (active) setSnapshot(latest); } catch { /* Sync has not run yet. */ }
      }
    }).catch(err => { if (active) setError(err instanceof Error ? err.message : "Could not check Zerodha status."); });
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
  async function sync() {
    setError(""); setNotice(""); setBusy(true);
    try { const result = await kiteRequest<KiteSnapshot>("/sync", "POST"); setSnapshot(result); await refreshStatus(); setNotice("Zerodha data synced successfully."); }
    catch (err) { setError(err instanceof Error ? err.message : "Could not sync Zerodha data."); }
    finally { setBusy(false); }
  }
  async function disconnect() {
    setError(""); setNotice(""); setBusy(true);
    try {
      await kiteRequest<{ disconnected: boolean }>("", "DELETE");
      setStatus({ connected: false, brokerUserId: null, brokerUserName: null, tokenExpiresAt: null, lastSyncedAt: null });
      setSnapshot(null); setNotice("Zerodha has been disconnected from this workspace.");
    } catch (err) { setError(err instanceof Error ? err.message : "Could not disconnect Zerodha."); }
    finally { setBusy(false); }
  }

  const orders = snapshot?.data.orders || [];
  const trades = snapshot?.data.trades || [];
  const positions = snapshot?.data.positions?.net || [];
  const holdings = snapshot?.data.holdings || [];

  return (
    <section className="zerodha-page">
      <div className="zerodha-hero"><div><span className="eyebrow">PHASE 3 · LIVE BROKER DATA</span><h2>Zerodha trading account</h2><p>Bring your real orders, executed trades, positions and holdings into Trading Yogis. Data is fetched server-side from Kite Connect.</p></div>
        <div className={status?.connected ? "broker-state connected" : "broker-state"}><i />{status?.connected ? "CONNECTED" : "NOT CONNECTED"}</div>
      </div>
      {error && <div className="notice notice-error" role="alert">{error}</div>}
      {notice && <div className="notice">{notice}</div>}
      {!status?.connected ? <div className="kite-connect-card"><div className="kite-connect-mark">Z</div><div className="kite-connect-copy"><h3>Connect your Zerodha account</h3><p>You will be redirected to Zerodha to sign in. Your Kite API secret stays on the server and is never sent to the browser.</p></div><button className="primary-button kite-connect-button" onClick={() => void connect()} disabled={busy}>{busy ? "Opening Zerodha…" : "Connect Zerodha"}</button></div> :
        <>
          <div className="kite-account-row"><div><span className="eyebrow">CONNECTED ACCOUNT</span><strong>{status.brokerUserName || status.brokerUserId}</strong><small>Client ID: {status.brokerUserId}</small></div>
            <div className="kite-actions"><button className="primary-button" onClick={() => void sync()} disabled={busy}>{busy ? "Syncing…" : "Sync live data"}</button><button className="outline-button" onClick={() => void disconnect()} disabled={busy}>Disconnect</button></div>
          </div>
          <div className="kite-meta-row"><span>Token expiry: {status.tokenExpiresAt ? new Date(status.tokenExpiresAt).toLocaleString("en-IN") : "—"}</span><span>Last sync: {status.lastSyncedAt ? new Date(status.lastSyncedAt).toLocaleString("en-IN") : "Not synced yet"}</span></div>
          <div className="kite-stats"><article><span>ORDERS TODAY</span><strong>{orders.length}</strong></article><article><span>EXECUTED TRADES</span><strong>{trades.length}</strong></article><article><span>NET POSITIONS</span><strong>{positions.filter(p => (p.quantity || 0) !== 0).length}</strong></article><article><span>HOLDINGS</span><strong>{holdings.length}</strong></article></div>
          {!snapshot && <div className="kite-table-card"><p className="kite-empty">Connected. Select “Sync live data” to fetch your latest account data.</p></div>}
          {snapshot && <>
            <InstrumentTable title="Net positions" rows={positions.filter(row => (row.quantity || 0) !== 0)} />
            <InstrumentTable title="Executed trades" rows={trades} /><InstrumentTable title="Orders today" rows={orders} /><InstrumentTable title="Holdings" rows={holdings} />
            <p className="kite-footnote">Synced at {new Date(snapshot.syncedAt).toLocaleString("en-IN")}. Order placement and modification are not enabled in this phase.</p>
          </>}
        </>}
      <div className="kite-disclaimer">Read-only broker connection · No order placement · No manual journal rows are created from this screen.</div>
    </section>
  );
}

function Workspace() {
  const { user, signOut } = useAuth();
  const [active, setActive] = useState("Overview");
  const { data, loading, error } = useQuery<MeData>(ME_QUERY, { skip: !user, fetchPolicy: "network-only" });
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("broker") === "zerodha") setActive("Zerodha");
  }, []);
  if (!user) return <AuthScreen />;
  const displayedUser = data?.me || user;
  const menu = ["Overview", "Trade Journal", "Zerodha", "Analytics", "AI Analyst", "Chart Analyst"];
  return (
    <main className="workspace">
      <aside className="sidebar"><div className="sidebar-brand"><div className="brand-mark small">TY<span>•</span></div><div><strong>TRADING YOGIS</strong><small>V2 WORKSPACE</small></div></div><div className="nav-caption">WORKSPACE</div>
        <nav>{menu.map((item, index) => <button key={item} className={active === item ? "nav-item active" : "nav-item"} onClick={() => setActive(item)}><span className="nav-icon">{["◫","▤","⌁","◌","✧","⌗"][index]}</span>{item}{index > 2 && <small>SOON</small>}</button>)}</nav>
        <div className="sidebar-bottom"><div className="account-avatar">{displayedUser.email.slice(0, 1).toUpperCase()}</div><div className="account-text"><strong>{displayedUser.email}</strong><small>{displayedUser.role}</small></div><button className="logout-button" onClick={() => void signOut()} title="Sign out">↗</button></div>
      </aside>
      <section className="main-area">
        <header className="topbar"><div><span className="eyebrow">TRADING YOGIS / V2</span><h1>{active}</h1></div><div className="topbar-right"><span className="status-chip"><i /> API FOUNDATION</span><button className="outline-button" onClick={() => void signOut()}>Sign out</button></div></header>
        {loading && <div className="notice">Verifying your session with GraphQL…</div>}{error && <div className="notice notice-error">GraphQL check failed: {error.message}</div>}
        {active === "Zerodha" ? <ZerodhaPanel /> : <>
          <section className="welcome-card"><div><span className="eyebrow">PHASE 1 · AUTH + GRAPHQL</span><h2>Your trading workspace starts here.</h2><p>Frontend and backend are connected through GraphQL. Your session is verified by Spring Security using a signed JWT.</p></div><div className="welcome-orbit">TY</div></section>
          <section className="stat-grid"><article className="stat-card"><span>AUTHENTICATION</span><strong>ACTIVE</strong><small>JWT access token</small></article><article className="stat-card"><span>GRAPHQL API</span><strong>{data?.apiStatus || "CHECKING"}</strong><small>Authenticated /graphql</small></article><article className="stat-card"><span>ACCOUNT ROLE</span><strong>{displayedUser.role}</strong><small>{displayedUser.email}</small></article></section>
          <section className="coming-card"><div className="coming-icon">✧</div><div><h3>{active === "Overview" ? "Foundation is ready for the next services." : active + " service is planned next."}</h3><p>Phase 1 establishes the secure React + GraphQL + Spring Boot base. Trading data and AI modules will be migrated in later phases.</p></div><span className="coming-label">PHASED BUILD</span></section>
        </>}
      </section>
    </main>
  );
}

export default function App() {
  const { ready, user } = useAuth();
  if (!ready) return <div className="boot-screen"><div className="brand-mark">TY<span>•</span></div><p>Restoring your secure session…</p></div>;
  return <Workspace key={user?.id || "signed-out"} />;
}
