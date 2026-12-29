import { useState, type FormEvent } from "react";
import { parse } from "graphql";
import { useQuery } from "@apollo/client/react";
import { useAuth } from "./auth/AuthContext";

const ME_QUERY = parse("query CurrentUser { me { id email role } apiStatus }");

type MeData = {
  me: { id: string; email: string; role: string };
  apiStatus: string;
};

function AuthScreen() {
  const { signIn, signUp } = useAuth();
  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      if (mode === "login") await signIn(email, password);
      else await signUp(email, password);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not sign in.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth-layout">
      <section className="auth-aside">
        <div className="brand-mark">TY<span>•</span></div>
        <p className="eyebrow">TRADING WORKSPACE · V2</p>
        <h1>Trade with a process.<br /><em>Learn with data.</em></h1>
        <p className="auth-copy">A new foundation for your trading journal, broker connections, performance analytics and AI trade intelligence.</p>
        <div className="auth-feature-list">
          <span><i /> Secure account access</span>
          <span><i /> Broker-ready architecture</span>
          <span><i /> One workspace for your trading process</span>
        </div>
        <div className="auth-aside-foot">BUILT FOR DISCIPLINED TRADERS</div>
      </section>
      <section className="auth-panel-wrap">
        <form className="auth-panel" onSubmit={submit}>
          <div className="panel-topline"><span>YOUR WORKSPACE</span><span className="version-pill">V2.0 FOUNDATION</span></div>
          <h2>{mode === "login" ? "Welcome back." : "Create your account."}</h2>
          <p className="muted">{mode === "login" ? "Sign in to continue to Trading Yogis." : "Your account will be protected with JWT authentication."}</p>
          <label>Email address</label>
          <input type="email" autoComplete="email" required value={email} onChange={e => setEmail(e.target.value)} placeholder="you@example.com" />
          <label>Password</label>
          <input type="password" autoComplete={mode === "login" ? "current-password" : "new-password"} minLength={10} required value={password} onChange={e => setPassword(e.target.value)} placeholder="At least 10 characters" />
          {error && <div className="form-error" role="alert">{error}</div>}
          <button className="primary-button" disabled={busy}>{busy ? "Please wait…" : mode === "login" ? "Sign in securely" : "Create account"}</button>
          <button className="text-button" type="button" onClick={() => { setMode(mode === "login" ? "register" : "login"); setError(""); }}>
            {mode === "login" ? "New to Trading Yogis? Create an account" : "Already have an account? Sign in"}
          </button>
          <div className="security-note"><span className="security-dot" /> JWT-secured API · Refresh token stored in an HttpOnly cookie</div>
        </form>
      </section>
    </main>
  );
}

function Workspace() {
  const { user, signOut } = useAuth();
  const [active, setActive] = useState("Overview");
  const { data, loading, error } = useQuery<MeData>(ME_QUERY, { skip: !user, fetchPolicy: "network-only" });

  if (!user) return <AuthScreen />;

  const displayedUser = data?.me || user;
  const menu = ["Overview", "Trade Journal", "Zerodha", "Analytics", "AI Analyst", "Chart Analyst"];

  return (
    <main className="workspace">
      <aside className="sidebar">
        <div className="sidebar-brand"><div className="brand-mark small">TY<span>•</span></div><div><strong>TRADING YOGIS</strong><small>V2 WORKSPACE</small></div></div>
        <div className="nav-caption">WORKSPACE</div>
        <nav>{menu.map((item, index) => <button key={item} className={active === item ? "nav-item active" : "nav-item"} onClick={() => setActive(item)}><span className="nav-icon">{["◫","▤","⌁","◌","✧","⌗"][index]}</span>{item}{index > 1 && <small>SOON</small>}</button>)}</nav>
        <div className="sidebar-bottom"><div className="account-avatar">{displayedUser.email.slice(0, 1).toUpperCase()}</div><div className="account-text"><strong>{displayedUser.email}</strong><small>{displayedUser.role}</small></div><button className="logout-button" onClick={() => void signOut()} title="Sign out">↗</button></div>
      </aside>
      <section className="main-area">
        <header className="topbar"><div><span className="eyebrow">TRADING YOGIS / V2</span><h1>{active}</h1></div><div className="topbar-right"><span className="status-chip"><i /> API FOUNDATION</span><button className="outline-button" onClick={() => void signOut()}>Sign out</button></div></header>
        {loading && <div className="notice">Verifying your session with GraphQL…</div>}
        {error && <div className="notice notice-error">GraphQL check failed: {error.message}</div>}
        <section className="welcome-card"><div><span className="eyebrow">PHASE 1 · AUTH + GRAPHQL</span><h2>Your trading workspace starts here.</h2><p>Frontend and backend are connected through GraphQL. Your session is verified by Spring Security using a signed JWT.</p></div><div className="welcome-orbit">TY</div></section>
        <section className="stat-grid">
          <article className="stat-card"><span>AUTHENTICATION</span><strong>ACTIVE</strong><small>JWT access token</small></article>
          <article className="stat-card"><span>GRAPHQL API</span><strong>{data?.apiStatus || "CHECKING"}</strong><small>Authenticated /graphql</small></article>
          <article className="stat-card"><span>ACCOUNT ROLE</span><strong>{displayedUser.role}</strong><small>{displayedUser.email}</small></article>
        </section>
        <section className="coming-card"><div className="coming-icon">✧</div><div><h3>{active === "Overview" ? "Foundation is ready for the next services." : active + " service is planned next."}</h3><p>Phase 1 establishes the secure React + GraphQL + Spring Boot base. Trading data and AI modules will be migrated in later phases without changing this sign-in foundation.</p></div><span className="coming-label">PHASED BUILD</span></section>
      </section>
    </main>
  );
}

export default function App() {
  const { ready, user } = useAuth();
  if (!ready) return <div className="boot-screen"><div className="brand-mark">TY<span>•</span></div><p>Restoring your secure session…</p></div>;
  return <Workspace key={user?.id || "signed-out"} />;
}