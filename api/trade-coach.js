const SUPABASE_URL = process.env.VITE_SUPABASE_URL;
const SUPABASE_PUBLISHABLE_KEY = process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
const MODEL = "google/gemini-3.5-flash-lite";
const recentCalls = globalThis.__tyCoachRecentCalls || (globalThis.__tyCoachRecentCalls = new Map());
const WINDOW_MS = 60 * 60 * 1000;
const MAX_CALLS_PER_HOUR = 4;

function send(res, status, body) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(body));
}

function round(value) {
  return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
}

function tradePnl(trade) {
  if (trade.exit_price === null || trade.exit_price === undefined || trade.exit_price === "") return null;
  const direction = trade.side === "Short" ? -1 : 1;
  return (Number(trade.exit_price) - Number(trade.entry_price)) *
    direction * Number(trade.quantity || 0) - Number(trade.charges || 0);
}

function aggregateTrades(rows) {
  const closed = rows.map((trade) => ({ ...trade, net_pnl: tradePnl(trade) }))
    .filter((trade) => trade.net_pnl !== null);
  const wins = closed.filter((trade) => trade.net_pnl > 0);
  const losses = closed.filter((trade) => trade.net_pnl < 0);
  const grossProfit = wins.reduce((sum, trade) => sum + trade.net_pnl, 0);
  const grossLoss = Math.abs(losses.reduce((sum, trade) => sum + trade.net_pnl, 0));
  const average = (items) => items.length
    ? items.reduce((sum, trade) => sum + trade.net_pnl, 0) / items.length
    : null;

  const byStrategy = new Map();
  for (const trade of closed) {
    const key = String(trade.strategy || "Not recorded").trim() || "Not recorded";
    const item = byStrategy.get(key) || { strategy: key, count: 0, wins: 0, netPnl: 0 };
    item.count += 1;
    item.wins += trade.net_pnl > 0 ? 1 : 0;
    item.netPnl += trade.net_pnl;
    byStrategy.set(key, item);
  }

  const rValues = closed.filter((trade) => Number(trade.stop_loss) > 0)
    .map((trade) => {
      const risk = Math.abs(Number(trade.entry_price) - Number(trade.stop_loss)) * Number(trade.quantity || 0);
      return risk > 0 ? trade.net_pnl / risk : null;
    }).filter((value) => value !== null);

  let currentLossStreak = 0;
  let maxLossStreak = 0;
  for (const trade of closed.slice().sort((a, b) =>
    String(a.trade_date).localeCompare(String(b.trade_date)) ||
    String(a.created_at || "").localeCompare(String(b.created_at || "")))) {
    if (trade.net_pnl < 0) currentLossStreak += 1;
    else if (trade.net_pnl > 0) currentLossStreak = 0;
    maxLossStreak = Math.max(maxLossStreak, currentLossStreak);
  }

  return {
    totalManualRecords: rows.length,
    closedTrades: closed.length,
    openTrades: rows.length - closed.length,
    wins: wins.length,
    losses: losses.length,
    breakeven: closed.length - wins.length - losses.length,
    winRatePercent: closed.length ? round((wins.length / closed.length) * 100) : null,
    netPnl: round(closed.reduce((sum, trade) => sum + trade.net_pnl, 0)),
    grossProfit: round(grossProfit),
    grossLoss: round(grossLoss),
    profitFactor: grossLoss ? round(grossProfit / grossLoss) : (grossProfit ? "no losing trades in sample" : null),
    averageWin: wins.length ? round(average(wins)) : null,
    averageLoss: losses.length ? round(average(losses)) : null,
    averageTrade: closed.length ? round(average(closed)) : null,
    averageRMultiple: rValues.length ? round(rValues.reduce((a, b) => a + b, 0) / rValues.length) : null,
    tradesWithStopLoss: closed.filter((trade) => Number(trade.stop_loss) > 0).length,
    tradesWithTarget: closed.filter((trade) => Number(trade.target_price) > 0).length,
    maximumLosingStreak: maxLossStreak,
    strategyBreakdown: [...byStrategy.values()].map((item) => ({
      strategy: item.strategy,
      count: item.count,
      wins: item.wins,
      netPnl: round(item.netPnl),
      winRatePercent: round((item.wins / item.count) * 100),
    })).sort((a, b) => b.count - a.count).slice(0, 12),
  };
}

async function getOwnedRows(path, accessToken) {
  const response = await fetch(SUPABASE_URL + "/rest/v1/" + path, {
    headers: {
      apikey: SUPABASE_PUBLISHABLE_KEY,
      Authorization: "Bearer " + accessToken,
      Accept: "application/json",
    },
  });
  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    throw new Error("Could not read your saved journal data (" + response.status + "): " + detail.slice(0, 180));
  }
  return response.json();
}

module.exports = async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return send(res, 405, { error: "Use POST to request a journal review." });
  }
  if (!SUPABASE_URL || !SUPABASE_PUBLISHABLE_KEY) {
    return send(res, 500, { error: "The AI Coach server is missing its Supabase configuration." });
  }

  const authHeader = req.headers.authorization || "";
  const accessToken = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : "";
  if (!accessToken) return send(res, 401, { error: "Please sign in to use your AI Coach." });

  const userResponse = await fetch(SUPABASE_URL + "/auth/v1/user", {
    headers: { apikey: SUPABASE_PUBLISHABLE_KEY, Authorization: "Bearer " + accessToken },
  }).catch(() => null);
  if (!userResponse || !userResponse.ok) return send(res, 401, { error: "Your session has expired. Sign in again." });

  const user = await userResponse.json();
  const userId = String(user && user.id || "");
  if (!userId) return send(res, 401, { error: "Could not verify your signed-in account." });

  const now = Date.now();
  const previous = (recentCalls.get(userId) || []).filter((time) => now - time < WINDOW_MS);
  if (previous.length >= MAX_CALLS_PER_HOUR) {
    return send(res, 429, { error: "You have reached the AI Coach limit of 4 reviews per hour. Try again later." });
  }

  const oidcToken = req.headers["x-vercel-oidc-token"];
  if (!oidcToken || typeof oidcToken !== "string") {
    return send(res, 503, { error: "AI Gateway authentication is not available on this deployment yet. Please retry after the latest deployment." });
  }

  let body = req.body;
  if (typeof body === "string") {
    try { body = JSON.parse(body); } catch { body = {}; }
  }
  const focusQuestion = typeof (body && body.focusQuestion) === "string"
    ? body.focusQuestion.trim().slice(0, 500)
    : "";

  try {
    // Supabase receives the user's JWT, so RLS restricts all rows to that user.
    const results = await Promise.all([
      getOwnedRows("trades?select=trade_date,symbol,side,market,quantity,entry_price,exit_price,charges,stop_loss,target_price,strategy,timeframe,notes,created_at&order=trade_date.desc&limit=250", accessToken),
      getOwnedRows("kite_trade_fills?select=trade_date,exchange,tradingsymbol,product,transaction_type,quantity,average_price,fill_timestamp&order=trade_date.desc&limit=100", accessToken).catch(() => []),
      getOwnedRows("kite_daily_snapshots?select=trade_date,orders_count,executions_count,day_pnl,day_realised,day_unrealised&order=trade_date.desc&limit=1", accessToken).catch(() => []),
    ]);
    const journal = results[0];
    const fills = results[1];
    const snapshots = results[2];
    const metrics = aggregateTrades(journal);

    if (metrics.closedTrades < 1) {
      return send(res, 409, {
        error: "There are no completed trades in your manual journal yet. Zerodha executions are individual fills, not paired buy/sell trades. Add at least one completed trade in Trade Journal; 5–10 completed trades will give the Coach a more useful sample.",
        metrics,
        importedFills: fills.length,
      });
    }

    const compactJournal = journal.map((trade) => ({
      date: trade.trade_date,
      symbol: trade.symbol,
      side: trade.side,
      market: trade.market,
      quantity: Number(trade.quantity || 0),
      entry: Number(trade.entry_price || 0),
      exit: trade.exit_price == null ? null : Number(trade.exit_price),
      charges: Number(trade.charges || 0),
      stopLoss: trade.stop_loss == null ? null : Number(trade.stop_loss),
      target: trade.target_price == null ? null : Number(trade.target_price),
      strategy: trade.strategy || "",
      timeframe: trade.timeframe || "",
      notes: String(trade.notes || "").slice(0, 240),
      netPnl: trade.exit_price == null ? null : round(tradePnl(trade)),
    }));

    const compactFills = fills.slice(0, 100).map((fill) => ({
      date: fill.trade_date,
      time: fill.fill_timestamp,
      symbol: fill.tradingsymbol,
      exchange: fill.exchange,
      product: fill.product,
      side: fill.transaction_type,
      quantity: Number(fill.quantity || 0),
      averagePrice: Number(fill.average_price || 0),
    }));

    const systemPrompt = [
      "You are THE TRADING YOGIS' private trading-journal coach.",
      "Your task is retrospective education: identify what the trader is doing well, what repeated behaviours may be hurting performance, and practical habits to test in the next 5–10 trades.",
      "Respond in simple Roman Hinglish, like a clear and respectful mentor. Avoid jargon or explain it simply.",
      "Use only the supplied journal records and metrics. Do not invent missing facts, entry reasons, market context, emotions, stop-loss execution, or strategy rules.",
      "A manual journal record is a completed trade only when it has an exit price. An individual Zerodha execution fill is not a complete round-trip trade. Never treat broker fills as paired wins or losses, and never infer win rate or realised performance from fills.",
      "Use exact examples from the supplied records (date, symbol, strategy, timeframe, values) to support every important observation. If evidence is weak, say so. Fewer than 10 completed trades is a small sample; clearly mark confidence as low.",
      "Assess consistency, win/loss size, profit factor, risk/reward where stop loss and target are recorded, strategy/timeframe differences, charges, trading frequency only when supported by execution records, and journal completeness.",
      "Do not give stock tips, entry/exit calls, price targets, guaranteed results, or predictions. Do not tell the user to increase position size. Focus on process and risk discipline.",
      "Use these headings: 1) Overall read; 2) What you are doing right; 3) What is hurting you / risks; 4) Patterns backed by evidence; 5) Three specific rules to test in the next 5–10 trades; 6) What to record better.",
      "If data does not support a conclusion, write 'abhi data kam hai' instead of guessing.",
    ].join("\n");

    const userPayload = {
      request: focusQuestion || "Review my full journal and identify my strongest habits, repeated mistakes, and the three most useful process improvements.",
      metrics: metrics,
      journalRecords: compactJournal,
      brokerExecutionFills: compactFills,
      latestBrokerSnapshot: snapshots[0] || null,
      note: "Broker fills and daily snapshots are context only; the manual journal is the source for completed-trade performance.",
    };

    previous.push(now);
    recentCalls.set(userId, previous);

    const gatewayResponse = await fetch("https://ai-gateway.vercel.sh/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + oidcToken,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: MODEL,
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: JSON.stringify(userPayload) },
        ],
        providerOptions: {
          gateway: {
            only: ["vertex"],
            zeroDataRetention: true,
          },
        },
        temperature: 0.2,
        max_tokens: 1500,
      }),
    });

    const gatewayBody = await gatewayResponse.json().catch(() => ({}));
    if (!gatewayResponse.ok) {
      let detail = gatewayBody && gatewayBody.error && gatewayBody.error.message || gatewayBody.message || "The AI service could not complete this review.";
      if (gatewayResponse.status === 403 && /zero data retention|zdr/i.test(String(detail))) {
        detail = "Private AI review needs Zero Data Retention. On Vercel Hobby, this currently requires purchased AI Gateway credits or an active Token Pass. Open Vercel AI Gateway to add credits, then retry.";
      }
      const status = gatewayResponse.status === 402 ? 402 : gatewayResponse.status === 429 ? 429 : gatewayResponse.status === 403 ? 403 : 502;
      return send(res, status, { error: String(detail).slice(0, 300) });
    }

    const analysis = gatewayBody && gatewayBody.choices && gatewayBody.choices[0] &&
      gatewayBody.choices[0].message && gatewayBody.choices[0].message.content;
    if (typeof analysis !== "string" || !analysis.trim()) {
      return send(res, 502, { error: "The AI service returned an empty review. Please try once more." });
    }

    const usage = gatewayBody.usage || {};
    return send(res, 200, {
      analysis: analysis.trim(),
      metrics: metrics,
      model: MODEL,
      provider: "vertex",
      usage: {
        inputTokens: Number(usage.prompt_tokens || 0),
        outputTokens: Number(usage.completion_tokens || 0),
      },
      generatedAt: new Date().toISOString(),
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unexpected AI Coach error.";
    return send(res, 500, { error: message.slice(0, 260) });
  }
};