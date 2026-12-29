import { useEffect, useMemo, useRef, useState } from "react";
import "./phase4.css";

export type KiteInstrument = {
  instrument_token?: number;
  tradingsymbol?: string;
  exchange?: string;
  transaction_type?: string;
  quantity?: number;
  filled_quantity?: number;
  average_price?: number;
  price?: number;
  last_price?: number;
  pnl?: number;
  m2m?: number;
  product?: string;
  status?: string;
  order_id?: string;
  trade_id?: string;
  exchange_timestamp?: string;
  fill_timestamp?: string;
  order_timestamp?: string;
};

export type KitePayload = {
  orders?: KiteInstrument[];
  trades?: KiteInstrument[];
  positions?: { net?: KiteInstrument[]; day?: KiteInstrument[] };
  holdings?: KiteInstrument[];
};

export type KiteSnapshot = { syncedAt: string; data: KitePayload };
export type KiteStatus = {
  connected: boolean;
  brokerUserId: string | null;
  brokerUserName: string | null;
  tokenExpiresAt: string | null;
  lastSyncedAt: string | null;
};

type Props = {
  active: string;
  userId: string;
  status: KiteStatus | null;
  snapshot: KiteSnapshot | null;
};

type AlertSettings = {
  dailyProfitTarget: string;
  dailyLossLimit: string;
  browserNotifications: boolean;
};

type AlertEvent = {
  id: string;
  title: string;
  message: string;
  createdAt: string;
};

type ClosedTrade = { symbol: string; pnl: number; quantity: number };

const money = (value: number | null | undefined) =>
  value == null || !Number.isFinite(value)
    ? "—"
    : new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 }).format(value);

const numberValue = (value: unknown): number | null => {
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : null;
};

const pnlForRows = (rows: KiteInstrument[] | undefined): number | null => {
  if (!rows?.length) return 0;
  let found = false;
  const total = rows.reduce((sum, row) => {
    const value = numberValue(row.pnl ?? row.m2m);
    if (value == null) return sum;
    found = true;
    return sum + value;
  }, 0);
  return found ? total : null;
};

const formatDateTime = (value?: string | null) =>
  value ? new Date(value).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "medium" }) : "Not synced yet";

const tradeTime = (trade: KiteInstrument) =>
  Date.parse(trade.exchange_timestamp || trade.fill_timestamp || trade.order_timestamp || "") || 0;

function matchClosedTrades(trades: KiteInstrument[]): ClosedTrade[] {
  const lots = new Map<string, { side: "BUY" | "SELL"; quantity: number; price: number }[]>();
  const closed: ClosedTrade[] = [];
  const ordered = [...trades].sort((a, b) => tradeTime(a) - tradeTime(b));

  for (const trade of ordered) {
    const symbol = [trade.exchange || "NSE", trade.tradingsymbol || "UNKNOWN", trade.product || ""].join(":");
    const side = (trade.transaction_type || "").toUpperCase();
    const quantity = Math.max(0, numberValue(trade.quantity ?? trade.filled_quantity) || 0);
    const price = numberValue(trade.average_price ?? trade.price);
    if (!quantity || price == null || (side !== "BUY" && side !== "SELL")) continue;

    const queue = lots.get(symbol) || [];
    let remaining = quantity;
    while (remaining > 0 && queue.length > 0 && queue[0].side !== side) {
      const open = queue[0];
      const matched = Math.min(remaining, open.quantity);
      const realised = open.side === "BUY"
        ? (price - open.price) * matched
        : (open.price - price) * matched;
      closed.push({ symbol, pnl: realised, quantity: matched });
      remaining -= matched;
      open.quantity -= matched;
      if (open.quantity <= 0.000001) queue.shift();
    }
    if (remaining > 0) queue.push({ side, quantity: remaining, price });
    lots.set(symbol, queue);
  }
  return closed;
}

function tradeMetrics(trades: KiteInstrument[]) {
  const closed = matchClosedTrades(trades);
  const winners = closed.filter((trade) => trade.pnl > 0);
  const losers = closed.filter((trade) => trade.pnl < 0);
  const grossTurnover = trades.reduce((sum, trade) => {
    const quantity = Math.max(0, numberValue(trade.quantity ?? trade.filled_quantity) || 0);
    const price = numberValue(trade.average_price ?? trade.price) || 0;
    return sum + quantity * price;
  }, 0);
  const symbols = new Set(trades.map((trade) => trade.tradingsymbol).filter(Boolean));
  const buyCount = trades.filter((trade) => (trade.transaction_type || "").toUpperCase() === "BUY").length;
  const sellCount = trades.filter((trade) => (trade.transaction_type || "").toUpperCase() === "SELL").length;
  const realised = closed.reduce((sum, trade) => sum + trade.pnl, 0);
  return {
    closed,
    winners,
    losers,
    grossTurnover,
    symbols: symbols.size,
    buyCount,
    sellCount,
    realised,
    winRate: closed.length ? (winners.length / closed.length) * 100 : null,
    averageWin: winners.length ? winners.reduce((sum, trade) => sum + trade.pnl, 0) / winners.length : null,
    averageLoss: losers.length ? losers.reduce((sum, trade) => sum + trade.pnl, 0) / losers.length : null,
  };
}

function StatCard({ label, value, hint, tone }: { label: string; value: string; hint?: string; tone?: "positive" | "negative" }) {
  return (
    <article className="p4-stat-card">
      <span>{label}</span>
      <strong className={tone === "positive" ? "p4-positive" : tone === "negative" ? "p4-negative" : ""}>{value}</strong>
      {hint && <small>{hint}</small>}
    </article>
  );
}

function EmptyState({ connected, onConnect }: { connected: boolean; onConnect?: () => void }) {
  return (
    <div className="p4-empty">
      <div className="p4-empty-mark">TY</div>
      <h3>{connected ? "Your first sync is needed" : "Connect your Zerodha account"}</h3>
      <p>{connected ? "Sync your portfolio to populate this workspace with executed trades, positions and performance data." : "Connect Zerodha from the Zerodha section. This workspace uses broker data, not sample trades."}</p>
      {onConnect && <button className="primary-button" onClick={onConnect}>Open Zerodha connection</button>}
    </div>
  );
}

function InstrumentTable({ title, rows }: { title: string; rows: KiteInstrument[] }) {
  return (
    <section className="p4-panel">
      <div className="p4-panel-heading"><h3>{title}</h3><span>{rows.length} rows</span></div>
      {!rows.length ? <p className="p4-muted p4-padding">No rows returned by Zerodha.</p> : (
        <div className="p4-table-scroll">
          <table className="p4-table">
            <thead><tr><th>Instrument</th><th>Side / Product</th><th>Qty</th><th>Avg. price</th><th>LTP</th><th>P&amp;L / Status</th></tr></thead>
            <tbody>{rows.map((row, index) => {
              const pnl = numberValue(row.pnl ?? row.m2m);
              return <tr key={row.trade_id || row.order_id || (row.tradingsymbol || "row") + index}>
                <td><strong>{row.tradingsymbol || "—"}</strong><small>{row.exchange || ""}</small></td>
                <td>{row.transaction_type || row.product || "—"}</td>
                <td>{row.filled_quantity ?? row.quantity ?? "—"}</td>
                <td>{numberValue(row.average_price ?? row.price) == null ? "—" : (numberValue(row.average_price ?? row.price) as number).toFixed(2)}</td>
                <td>{numberValue(row.last_price) == null ? "—" : (numberValue(row.last_price) as number).toFixed(2)}</td>
                <td>{pnl != null ? <span className={pnl >= 0 ? "p4-positive" : "p4-negative"}>{money(pnl)}</span> : row.status || "—"}</td>
              </tr>;
            })}</tbody>
          </table>
        </div>
      )}
    </section>
  );
}

export function Phase4View({ active, userId, status, snapshot }: Props) {
  const [settings, setSettings] = useState<AlertSettings>({ dailyProfitTarget: "", dailyLossLimit: "", browserNotifications: false });
  const [events, setEvents] = useState<AlertEvent[]>([]);
  const [storageLoaded, setStorageLoaded] = useState(false);
  const firedKeys = useRef<Set<string>>(new Set());
  const previousTradeIds = useRef<Set<string> | null>(null);
  const lastEventId = useRef(0);

  useEffect(() => {
    try {
      const saved = localStorage.getItem("ty-phase4-alert-settings-" + userId);
      if (saved) setSettings({ ...{ dailyProfitTarget: "", dailyLossLimit: "", browserNotifications: false }, ...JSON.parse(saved) });
      const savedEvents = localStorage.getItem("ty-phase4-alert-events-" + userId);
      if (savedEvents) {
        const parsedEvents = JSON.parse(savedEvents) as AlertEvent[];
        setEvents(parsedEvents);
        const dateKey = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
        if (parsedEvents.some((event) => event.title === "Daily profit target reached")) firedKeys.current.add(dateKey + ":profit");
        if (parsedEvents.some((event) => event.title === "Daily loss limit reached")) firedKeys.current.add(dateKey + ":loss");
      }
    } catch {
      // Keep safe defaults if browser storage is unavailable or malformed.
    } finally {
      setStorageLoaded(true);
    }
  }, [userId]);

  useEffect(() => {
    if (!storageLoaded) return;
    try { localStorage.setItem("ty-phase4-alert-settings-" + userId, JSON.stringify(settings)); } catch { /* Storage can be disabled. */ }
  }, [settings, userId, storageLoaded]);

  useEffect(() => {
    if (!storageLoaded) return;
    try { localStorage.setItem("ty-phase4-alert-events-" + userId, JSON.stringify(events.slice(0, 30))); } catch { /* Storage can be disabled. */ }
  }, [events, userId, storageLoaded]);

  const trades = snapshot?.data.trades || [];
  const orders = snapshot?.data.orders || [];
  const netPositions = (snapshot?.data.positions?.net || []).filter((row) => (numberValue(row.quantity) || 0) !== 0);
  const dayPositions = snapshot?.data.positions?.day || [];
  const dayPnl = pnlForRows(dayPositions);
  const netPnl = pnlForRows(snapshot?.data.positions?.net);
  const metrics = useMemo(() => tradeMetrics(trades), [trades]);
  const currentPnl = dayPnl ?? netPnl;

  function addEvent(title: string, message: string, dedupeKey: string) {
    if (firedKeys.current.has(dedupeKey)) return;
    firedKeys.current.add(dedupeKey);
    const event: AlertEvent = {
      id: Date.now().toString(36) + "-" + (++lastEventId.current),
      title,
      message,
      createdAt: new Date().toISOString(),
    };
    setEvents((current) => [event, ...current].slice(0, 30));
    if (settings.browserNotifications && "Notification" in window && Notification.permission === "granted") {
      new Notification(title, { body: message });
    }
  }

  useEffect(() => {
    if (currentPnl == null || !snapshot) return;
    const dateKey = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
    const target = numberValue(settings.dailyProfitTarget);
    const lossLimit = numberValue(settings.dailyLossLimit);
    if (target != null && target > 0 && currentPnl >= target) {
      addEvent("Daily profit target reached", "Current broker-reported P&L is " + money(currentPnl) + ".", dateKey + ":profit");
    }
    if (lossLimit != null && lossLimit > 0 && currentPnl <= -lossLimit) {
      addEvent("Daily loss limit reached", "Current broker-reported P&L is " + money(currentPnl) + ".", dateKey + ":loss");
    }
  }, [snapshot, currentPnl, settings.dailyProfitTarget, settings.dailyLossLimit, settings.browserNotifications]);

  useEffect(() => {
    if (!snapshot) return;
    const currentIds = new Set(trades.map((trade) => trade.trade_id).filter((id): id is string => Boolean(id)));
    if (previousTradeIds.current) {
      const additions = [...currentIds].filter((id) => !previousTradeIds.current?.has(id));
      if (additions.length) {
        addEvent("New execution received", additions.length + " new executed trade(s) arrived from Zerodha.", "fills:" + [...additions].sort().join(","));
      }
    }
    previousTradeIds.current = currentIds;
  }, [snapshot]);

  function updateSetting<K extends keyof AlertSettings>(key: K, value: AlertSettings[K]) {
    setSettings((current) => ({ ...current, [key]: value }));
  }

  async function enableNotifications() {
    if (!("Notification" in window)) {
      addEvent("Browser notifications unavailable", "This browser does not support desktop notifications.", "notifications-unavailable");
      return;
    }
    const permission = await Notification.requestPermission();
    updateSetting("browserNotifications", permission === "granted");
    if (permission === "granted") {
      new Notification("Trading Yogis alerts enabled", { body: "You will receive alerts while this app is open." });
    }
  }

  const connected = Boolean(status?.connected);
  const hasData = Boolean(snapshot);

  const insights: string[] = [];
  if (!trades.length) insights.push("No executed trades are present in the latest broker snapshot. Sync after your next execution to start building a trade review.");
  if (metrics.winRate != null && metrics.winRate < 40) insights.push("Your matched-trade win rate is below 40%. Review entry selection and whether losing trades are being exited according to plan.");
  if (metrics.winRate != null && metrics.winRate >= 60) insights.push("Your matched-trade win rate is above 60%. Check that average losses are not materially larger than average wins.");
  if (metrics.averageWin != null && metrics.averageLoss != null && Math.abs(metrics.averageLoss) > metrics.averageWin) insights.push("Your average matched loss is larger than your average win. Review stop placement and loss-cutting discipline.");
  if (netPositions.length > 5) insights.push("You have more than five open net positions. Review whether your exposure is concentrated or difficult to monitor.");
  if (metrics.symbols > 0 && metrics.symbols > 8) insights.push("You traded more than eight symbols today. Check whether spreading attention across too many instruments affected execution quality.");
  if (insights.length < 2 && trades.length > 0) insights.push("Keep the next review focused on process: entry reason, planned risk, exit reason and whether the trade followed your setup.");

  const reportPrompt = [
    "Act as a disciplined Indian-market trading journal analyst. Review the broker data below.",
    "Do not invent missing facts. Clearly separate broker-reported position P&L from estimated FIFO matched-trade P&L. Matched-trade P&L is gross and excludes charges.",
    "Return: (1) performance summary, (2) strongest behaviour, (3) biggest risk or mistake, (4) three practical process improvements, (5) questions I should answer in my journal. Do not give stock tips or predict prices.",
    JSON.stringify({
      syncedAt: snapshot?.syncedAt || null,
      dayPnlFromBrokerPositions: dayPnl,
      netPnlFromBrokerPositions: netPnl,
      orders: orders.length,
      executedTrades: trades.length,
      activeNetPositions: netPositions.length,
      symbols: metrics.symbols,
      matchedClosedTradeCount: metrics.closed.length,
      estimatedGrossFifoRealisedPnlBeforeCharges: metrics.realised,
      matchedWinRatePercent: metrics.winRate,
      averageMatchedWin: metrics.averageWin,
      averageMatchedLoss: metrics.averageLoss,
      grossTurnover: metrics.grossTurnover,
      executedTradesData: trades,
      openPositions: netPositions,
    }, null, 2),
  ].join("\n\n");

  async function copyReport() {
    try {
      await navigator.clipboard.writeText(reportPrompt);
      addEvent("AI review context copied", "Paste the copied report context into ChatGPT for a deeper review.", "copied:" + snapshot?.syncedAt);
    } catch {
      addEvent("Copy was blocked", "Your browser blocked clipboard access. Try the copy action from a secure browser tab.", "copy-blocked:" + Date.now());
    }
  }

  if (active === "Trade Journal") {
    if (!connected || !hasData) return <EmptyState connected={connected} />;
    return <div className="p4-page">
      <div className="p4-page-head"><div><span className="p4-eyebrow">PHASE 4 · BROKER EXECUTIONS</span><h2>Trade journal</h2><p>Executed trades and order history imported from Zerodha. This view does not create manual journal rows.</p></div><span className="p4-sync-label">Synced {formatDateTime(snapshot?.syncedAt)}</span></div>
      <div className="p4-stats-grid">
        <StatCard label="EXECUTED TRADES" value={String(trades.length)} />
        <StatCard label="ORDERS TODAY" value={String(orders.length)} />
        <StatCard label="SYMBOLS TRADED" value={String(metrics.symbols)} />
        <StatCard label="GROSS TURNOVER" value={money(metrics.grossTurnover)} />
      </div>
      <InstrumentTable title="Executed trades" rows={trades} />
      <InstrumentTable title="Orders today" rows={orders} />
    </div>;
  }

  if (active === "Analytics") {
    if (!connected || !hasData) return <EmptyState connected={connected} />;
    return <div className="p4-page">
      <div className="p4-page-head"><div><span className="p4-eyebrow">PHASE 4 · PERFORMANCE</span><h2>Trading analytics</h2><p>Broker-reported position P&amp;L and a separate FIFO estimate from today’s executions.</p></div><span className="p4-sync-label">Synced {formatDateTime(snapshot?.syncedAt)}</span></div>
      <div className="p4-stats-grid">
        <StatCard label="DAY P&L · BROKER" value={money(dayPnl)} tone={dayPnl == null ? undefined : dayPnl >= 0 ? "positive" : "negative"} />
        <StatCard label="NET P&L · BROKER" value={money(netPnl)} tone={netPnl == null ? undefined : netPnl >= 0 ? "positive" : "negative"} />
        <StatCard label="FIFO MATCHED P&L" value={money(metrics.realised)} hint="Gross estimate before charges" tone={metrics.realised >= 0 ? "positive" : "negative"} />
        <StatCard label="MATCHED WIN RATE" value={metrics.winRate == null ? "—" : metrics.winRate.toFixed(1) + "%"} hint={metrics.closed.length + " matched closes"} />
        <StatCard label="AVERAGE WIN" value={money(metrics.averageWin)} tone="positive" />
        <StatCard label="AVERAGE LOSS" value={money(metrics.averageLoss)} tone="negative" />
        <StatCard label="BUY EXECUTIONS" value={String(metrics.buyCount)} />
        <StatCard label="SELL EXECUTIONS" value={String(metrics.sellCount)} />
      </div>
      <div className="p4-note">FIFO matching only uses executions included in this broker snapshot. It is an estimate, excludes brokerage, taxes and other charges, and may not represent multi-day realised P&amp;L. Use Zerodha’s broker-reported P&amp;L as the source of truth for account totals.</div>
      <InstrumentTable title="Open net positions" rows={netPositions} />
    </div>;
  }

  if (active === "AI Analyst") {
    if (!connected || !hasData) return <EmptyState connected={connected} />;
    return <div className="p4-page">
      <div className="p4-page-head"><div><span className="p4-eyebrow">PHASE 4 · TRADE INTELLIGENCE</span><h2>AI analyst</h2><p>Evidence-based review signals calculated from the latest Zerodha executions and positions.</p></div><span className="p4-sync-label">Synced {formatDateTime(snapshot?.syncedAt)}</span></div>
      <div className="p4-coach-card">
        <div><span className="p4-eyebrow">TRADE COACH</span><h3>Your review starts with actual executions.</h3><p>The signals below are computed locally. Copy the full broker context to ChatGPT when you want a deeper natural-language review.</p></div>
        <button className="primary-button" onClick={() => void copyReport()}>Copy AI review context</button>
      </div>
      <div className="p4-insights-grid">
        {insights.map((insight, index) => <article className="p4-insight" key={index}><span>INSIGHT {String(index + 1).padStart(2, "0")}</span><p>{insight}</p></article>)}
      </div>
      <div className="p4-note">These are rules-based observations, not an external AI model’s output. FIFO estimates exclude charges; this is a trading-process review, not a recommendation to buy or sell securities.</div>
    </div>;
  }

  if (active === "Alerts") {
    const target = numberValue(settings.dailyProfitTarget);
    const lossLimit = numberValue(settings.dailyLossLimit);
    return <div className="p4-page">
      <div className="p4-page-head"><div><span className="p4-eyebrow">PHASE 4 · RISK GUARDRAILS</span><h2>Trading alerts</h2><p>Set your own P&amp;L thresholds. Alerts are evaluated whenever the portfolio sync completes while this app is open.</p></div><span className="p4-sync-label">{connected ? "Zerodha " + (currentPnl == null ? "P&L unavailable" : "P&L " + money(currentPnl)) : "Broker not connected"}</span></div>
      <section className="p4-panel p4-alert-settings">
        <div className="p4-panel-heading"><h3>Daily P&amp;L thresholds</h3><span>Saved on this browser for this account</span></div>
        <div className="p4-alert-fields">
          <label><span>Profit target (₹)</span><input type="number" min="0" step="100" placeholder="e.g. 1500" value={settings.dailyProfitTarget} onChange={(event) => updateSetting("dailyProfitTarget", event.target.value)} /></label>
          <label><span>Maximum daily loss (₹)</span><input type="number" min="0" step="100" placeholder="e.g. 1000" value={settings.dailyLossLimit} onChange={(event) => updateSetting("dailyLossLimit", event.target.value)} /></label>
        </div>
        <div className="p4-alert-summary">
          <span>{target != null && target > 0 ? "Profit alert at " + money(target) : "Profit alert not set"}</span>
          <span>{lossLimit != null && lossLimit > 0 ? "Loss alert at -" + money(lossLimit) : "Loss alert not set"}</span>
        </div>
        <button className="outline-button" onClick={() => void enableNotifications()}>{settings.browserNotifications && "Notification" in window && Notification.permission === "granted" ? "Browser notifications enabled" : "Enable browser notifications"}</button>
        <p className="p4-muted">Browser alerts work while Trading Yogis is open. Background push alerts are not included yet.</p>
      </section>
      <section className="p4-panel">
        <div className="p4-panel-heading"><h3>Recent alerts</h3><span>{events.length} events</span></div>
        {!events.length ? <p className="p4-muted p4-padding">No alerts have fired. Set a threshold or wait for a new execution.</p> : <div className="p4-events">{events.map((event) => <article key={event.id}><div><strong>{event.title}</strong><p>{event.message}</p></div><time>{new Date(event.createdAt).toLocaleString("en-IN")}</time></article>)}</div>}
      </section>
    </div>;
  }

  if (active === "Overview") {
    if (!connected || !hasData) return <EmptyState connected={connected} />;
    const positionRows = netPositions.slice(0, 6);
    return <div className="p4-page">
      <div className="p4-page-head"><div><span className="p4-eyebrow">TRADING YOGIS · PHASE 4</span><h2>Trading overview</h2><p>Your portfolio activity, performance and trade discipline in one place.</p></div><div className="p4-live-state"><i /> AUTO REFRESH · 60 SEC</div></div>
      <div className="p4-stats-grid">
        <StatCard label="DAY P&L · BROKER" value={money(dayPnl)} hint="Portfolio positions" tone={dayPnl == null ? undefined : dayPnl >= 0 ? "positive" : "negative"} />
        <StatCard label="NET P&L · BROKER" value={money(netPnl)} hint="Current net positions" tone={netPnl == null ? undefined : netPnl >= 0 ? "positive" : "negative"} />
        <StatCard label="EXECUTED TRADES" value={String(trades.length)} hint="Today from Zerodha" />
        <StatCard label="OPEN POSITIONS" value={String(netPositions.length)} hint={String(snapshot?.data.holdings?.length || 0) + " holdings"} />
      </div>
      <div className="p4-overview-grid">
        <section className="p4-panel">
          <div className="p4-panel-heading"><h3>Open positions</h3><span>{netPositions.length} active</span></div>
          {!positionRows.length ? <p className="p4-muted p4-padding">No open net positions currently returned.</p> : <div className="p4-position-list">{positionRows.map((row, index) => {
            const rowPnl = numberValue(row.pnl ?? row.m2m);
            return <article key={(row.tradingsymbol || "position") + index}><div><strong>{row.tradingsymbol || "—"}</strong><small>{row.exchange || ""} · {row.product || "—"} · Qty {row.quantity ?? "—"}</small></div><b className={rowPnl == null ? "" : rowPnl >= 0 ? "p4-positive" : "p4-negative"}>{money(rowPnl)}</b></article>;
          })}</div>}
        </section>
        <section className="p4-panel">
          <div className="p4-panel-heading"><h3>Session activity</h3><span>{formatDateTime(snapshot?.syncedAt)}</span></div>
          <div className="p4-activity-grid">
            <div><span>ORDERS</span><strong>{orders.length}</strong></div>
            <div><span>BUY FILLS</span><strong>{metrics.buyCount}</strong></div>
            <div><span>SELL FILLS</span><strong>{metrics.sellCount}</strong></div>
            <div><span>MATCHED CLOSES</span><strong>{metrics.closed.length}</strong></div>
          </div>
          <p className="p4-muted p4-small">Portfolio data auto-refreshes every 60 seconds during Indian market hours while this browser tab is visible. Last sync: {formatDateTime(snapshot?.syncedAt)}.</p>
        </section>
      </div>
      <div className="p4-note">Your current API plan supplies portfolio/order data, not a live tick-by-tick price feed. Live quote streaming requires the paid Kite Connect plan. Portfolio P&amp;L is displayed from the values returned by Zerodha.</div>
    </div>;
  }

  return null;
}
