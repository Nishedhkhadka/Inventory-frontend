import { useEffect, useState, useCallback } from "react";
import {
  Plus,
  FileDown,
  PackageCheck,
  AlertTriangle,
  Receipt,
  Eye,
  EyeOff,
} from "lucide-react";
import { fetchSummary, fetchPnL } from "../api/analytics";
import { exportAllUrl } from "../api/export";
import { fetchPendingPackaging } from "../api/packaging";
import { fetchProducts } from "../api/products";
import { fetchSales } from "../api/sales";
import KPICard from "../components/KPICard";
import RevenueChart from "../components/RevenueChart";
import TopProductsChart from "../components/TopProductsChart";
import ExpenseDonut from "../components/ExpenseDonut";
import DateRangeFilter, { presetToRange } from "../components/DateRangeFilter";
import PnLStatement from "../components/PnLStatement";
import { formatMoney } from "../utils/currency";
import { downloadFile } from "../utils/download";
import { groupPendingPackages } from "../utils/packaging";
import { useAuth } from "../context/AuthContext";

function todayStr() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function getTimeGreeting(date = new Date()) {
  const hour = date.getHours();
  if (hour >= 5 && hour < 12) return "Good morning";
  if (hour >= 12 && hour < 17) return "Good afternoon";
  if (hour >= 17 && hour < 22) return "Good evening";
  return "Good night";
}

function getUserDisplayName(user) {
  if (!user) return "there";
  const raw =
    user.name ||
    user.fullName ||
    user.username ||
    (typeof user.email === "string" ? user.email.split("@")[0] : "");
  const cleaned = String(raw || "").trim();
  if (!cleaned) return "there";
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
}

// Maps WMO weather codes + time of day to one of:
// "rain" | "cloud" | "half-cloud" | "sun" | "moon-stars"
function resolveSkyIconType(weatherCode, hour = new Date().getHours()) {
  const isDaytime = hour >= 6 && hour < 18;

  if (typeof weatherCode === "number") {
    // Rain, drizzle, showers, thunderstorms
    if (
      (weatherCode >= 51 && weatherCode <= 67) ||
      (weatherCode >= 80 && weatherCode <= 82) ||
      weatherCode >= 95
    ) {
      return "rain";
    }
    // Overcast / fog / heavy cloud
    if (weatherCode === 3 || weatherCode === 45 || weatherCode === 48) {
      return "cloud";
    }
    // Partly cloudy / scattered clouds
    if (weatherCode === 1 || weatherCode === 2) {
      return "half-cloud";
    }
    // Clear sky
    if (weatherCode === 0) {
      return isDaytime ? "sun" : "moon-stars";
    }
  }

  return isDaytime ? "sun" : "moon-stars";
}

function useLiveSkyIconType(dateTick) {
  const [skyType, setSkyType] = useState(() =>
    resolveSkyIconType(null, new Date().getHours()),
  );
  const [weatherCode, setWeatherCode] = useState(null);

  useEffect(() => {
    setSkyType(resolveSkyIconType(weatherCode, new Date().getHours()));
  }, [weatherCode, dateTick]);

  useEffect(() => {
    let cancelled = false;

    const fetchWeatherForCoords = async (lat, lon) => {
      try {
        const res = await fetch(
          `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=weather_code`,
        );
        if (!res.ok) return;
        const data = await res.json();
        const code = data?.current?.weather_code;
        if (!cancelled && typeof code === "number") {
          setWeatherCode(code);
          setSkyType(resolveSkyIconType(code, new Date().getHours()));
        }
      } catch {
        // Keep time-of-day fallback silently
      }
    };

    if (typeof navigator !== "undefined" && navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          fetchWeatherForCoords(pos.coords.latitude, pos.coords.longitude);
        },
        () => {
          // Permission denied or unavailable — keep time-of-day fallback
        },
        { timeout: 6000, maximumAge: 600000 },
      );
    }

    return () => {
      cancelled = true;
    };
  }, []);

  return skyType;
}

function AnimatedSkyIcon({ type }) {
  const titleMap = {
    sun: "Sunny",
    "moon-stars": "Clear night with stars",
    "half-cloud": "Partly cloudy",
    cloud: "Cloudy",
    rain: "Rain",
  };

  return (
    <span
      className="inline-flex items-center justify-center w-6 h-6 shrink-0 select-none"
      title={titleMap[type] || "Weather"}
      aria-label={titleMap[type] || "Weather"}
    >
      {type === "sun" && (
        <svg viewBox="0 0 24 24" className="w-5 h-5 zeno-sun-spin" fill="none">
          <circle cx="12" cy="12" r="4.5" fill="#F59E0B" />
          <g stroke="#F59E0B" strokeWidth="2" strokeLinecap="round">
            <line x1="12" y1="2.2" x2="12" y2="4.5" />
            <line x1="12" y1="19.5" x2="12" y2="21.8" />
            <line x1="2.2" y1="12" x2="4.5" y2="12" />
            <line x1="19.5" y1="12" x2="21.8" y2="12" />
            <line x1="5.07" y1="5.07" x2="6.7" y2="6.7" />
            <line x1="17.3" y1="17.3" x2="18.93" y2="18.93" />
            <line x1="18.93" y1="5.07" x2="17.3" y2="6.7" />
            <line x1="6.7" y1="17.3" x2="5.07" y2="18.93" />
          </g>
        </svg>
      )}

      {type === "moon-stars" && (
        <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none">
          <path
            d="M19.5 14.8A7.5 7.5 0 0 1 9.2 4.5a7.5 7.5 0 1 0 10.3 10.3Z"
            fill="#FBBF24"
            className="zeno-moon-rock"
          />
          <circle
            cx="17.5"
            cy="5.5"
            r="1.3"
            fill="#FDE68A"
            className="zeno-star-1"
          />
          <circle
            cx="20.5"
            cy="9"
            r="1"
            fill="#FDE68A"
            className="zeno-star-2"
          />
        </svg>
      )}

      {type === "half-cloud" && (
        <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none">
          <g className="zeno-sun-spin">
            <circle cx="9" cy="8.5" r="3.5" fill="#F59E0B" />
            <g stroke="#F59E0B" strokeWidth="1.6" strokeLinecap="round">
              <line x1="9" y1="2.2" x2="9" y2="3.8" />
              <line x1="2.7" y1="8.5" x2="4.3" y2="8.5" />
              <line x1="4.55" y1="4.05" x2="5.68" y2="5.18" />
              <line x1="13.45" y1="4.05" x2="12.32" y2="5.18" />
            </g>
          </g>
          <path
            d="M8.5 19h8.5a3.5 3.5 0 0 0 .3-7A4.8 4.8 0 0 0 8.1 10.5 3.8 3.8 0 0 0 8.5 19Z"
            fill="#E2E8F0"
            stroke="#94A3B8"
            strokeWidth="1.2"
            className="zeno-cloud-drift"
          />
        </svg>
      )}

      {type === "cloud" && (
        <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none">
          <path
            d="M6.8 18.5h10.7a3.8 3.8 0 0 0 .3-7.6 5.2 5.2 0 0 0-10-1.6A4.2 4.2 0 0 0 6.8 18.5Z"
            fill="#CBD5E1"
            stroke="#94A3B8"
            strokeWidth="1.3"
            className="zeno-cloud-drift"
          />
        </svg>
      )}

      {type === "rain" && (
        <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none">
          <path
            d="M6.5 15.5h11a3.5 3.5 0 0 0 .3-7 4.8 4.8 0 0 0-9.3-1.4A3.8 3.8 0 0 0 6.5 15.5Z"
            fill="#94A3B8"
            stroke="#64748B"
            strokeWidth="1.2"
          />
          <line
            x1="8.5"
            y1="17.5"
            x2="7.5"
            y2="21"
            stroke="#38BDF8"
            strokeWidth="1.8"
            strokeLinecap="round"
            className="zeno-rain-drop-1"
          />
          <line
            x1="12.5"
            y1="17.5"
            x2="11.5"
            y2="21"
            stroke="#38BDF8"
            strokeWidth="1.8"
            strokeLinecap="round"
            className="zeno-rain-drop-2"
          />
          <line
            x1="16.5"
            y1="17.5"
            x2="15.5"
            y2="21"
            stroke="#38BDF8"
            strokeWidth="1.8"
            strokeLinecap="round"
            className="zeno-rain-drop-3"
          />
        </svg>
      )}
    </span>
  );
}

// Regular users never see revenue/expense/profit figures — just the
// operational facts they need day to day. Built entirely from endpoints
// that don't require admin (packaging + inventory + sales counts), so
// there's no risk of a stray fetch to the financial endpoints leaking an
// error state onto their screen.
function SimpleDashboard({ onNavigate, user }) {
  const [pendingCount, setPendingCount] = useState(null);
  const [lowStockCount, setLowStockCount] = useState(null);
  const [todayOrders, setTodayOrders] = useState(null);
  const [greeting, setGreeting] = useState(() => getTimeGreeting());
  const [tick, setTick] = useState(0);
  const [showGreeting, setShowGreeting] = useState(true);
  const [greetingVisible, setGreetingVisible] = useState(true);

  const skyType = useLiveSkyIconType(tick);

  useEffect(() => {
    const interval = setInterval(() => {
      setGreeting(getTimeGreeting());
      setTick((t) => t + 1);
    }, 60000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    const fadeTimer = setTimeout(() => {
      setGreetingVisible(false);
    }, 8000);
    const removeTimer = setTimeout(() => {
      setShowGreeting(false);
    }, 8500);
    return () => {
      clearTimeout(fadeTimer);
      clearTimeout(removeTimer);
    };
  }, []);

  useEffect(() => {
    const today = todayStr();
    fetchPendingPackaging().then((rows) => {
      const packageGroups = groupPendingPackages(rows);
      setPendingCount(packageGroups.length);
    });
    fetchProducts({ lowStockOnly: true }).then((rows) =>
      setLowStockCount(rows.length),
    );
    fetchSales({ from: today, to: today, limit: 1 }).then((res) =>
      setTodayOrders(res.total ?? 0),
    );
  }, []);

  const displayName = getUserDisplayName(user);

  return (
    <div className="space-y-6">
      <style>{`
        @keyframes zenoWaveHand {
          0%, 100% { transform: rotate(0deg); }
          15% { transform: rotate(18deg); }
          30% { transform: rotate(-12deg); }
          45% { transform: rotate(16deg); }
          60% { transform: rotate(-8deg); }
          75% { transform: rotate(10deg); }
        }
        .zeno-wave-hand {
          display: inline-block;
          transform-origin: 72% 72%;
          animation: zenoWaveHand 2.2s ease-in-out infinite;
        }
        @keyframes zenoSunSpin {
          from { transform: rotate(0deg); }
          to { transform: rotate(360deg); }
        }
        .zeno-sun-spin {
          transform-box: fill-box;
          transform-origin: center;
          animation: zenoSunSpin 10s linear infinite;
        }
        @keyframes zenoMoonRock {
          0%, 100% { transform: rotate(-6deg); }
          50% { transform: rotate(6deg); }
        }
        .zeno-moon-rock {
          transform-box: fill-box;
          transform-origin: center;
          animation: zenoMoonRock 4s ease-in-out infinite;
        }
        @keyframes zenoStarTwinkle {
          0%, 100% { opacity: 0.35; transform: scale(0.85); }
          50% { opacity: 1; transform: scale(1.15); }
        }
        .zeno-star-1 {
          transform-box: fill-box;
          transform-origin: center;
          animation: zenoStarTwinkle 2s ease-in-out infinite;
        }
        .zeno-star-2 {
          transform-box: fill-box;
          transform-origin: center;
          animation: zenoStarTwinkle 2s ease-in-out 0.9s infinite;
        }
        @keyframes zenoCloudDrift {
          0%, 100% { transform: translateX(-1px); }
          50% { transform: translateX(1.5px); }
        }
        .zeno-cloud-drift {
          transform-box: fill-box;
          transform-origin: center;
          animation: zenoCloudDrift 3.6s ease-in-out infinite;
        }
        @keyframes zenoRainFall {
          0% { transform: translateY(-2px); opacity: 0.2; }
          60% { opacity: 1; }
          100% { transform: translateY(2.5px); opacity: 0; }
        }
        .zeno-rain-drop-1 {
          transform-box: fill-box;
          transform-origin: center;
          animation: zenoRainFall 1.1s linear infinite;
        }
        .zeno-rain-drop-2 {
          transform-box: fill-box;
          transform-origin: center;
          animation: zenoRainFall 1.1s linear 0.35s infinite;
        }
        .zeno-rain-drop-3 {
          transform-box: fill-box;
          transform-origin: center;
          animation: zenoRainFall 1.1s linear 0.7s infinite;
        }
        @media (prefers-reduced-motion: reduce) {
          .zeno-wave-hand,
          .zeno-sun-spin,
          .zeno-moon-rock,
          .zeno-star-1,
          .zeno-star-2,
          .zeno-cloud-drift,
          .zeno-rain-drop-1,
          .zeno-rain-drop-2,
          .zeno-rain-drop-3 {
            animation: none;
          }
        }
      `}</style>

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          {showGreeting && (
            <div
              className={`transition-all duration-500 ease-out overflow-hidden ${
                greetingVisible
                  ? "opacity-100 translate-y-0 mb-1"
                  : "opacity-0 -translate-y-1.5 max-h-0 mb-0 pointer-events-none"
              }`}
            >
              <p className="text-lg font-bold text-ink flex items-center gap-1.5">
                <span>
                  {greeting}, {displayName}
                </span>
                <span
                  className="zeno-wave-hand text-base select-none"
                  role="img"
                  aria-label="Waving hand"
                >
                  
                </span>
                <AnimatedSkyIcon type={skyType} />
              </p>
            </div>
          )}
          <h1 className="font-display text-xl sm:text-2xl text-ink">
            Dashboard
          </h1>
          <p className="text-sm text-muted mt-1">Today at a glance.</p>
        </div>
        <button
          onClick={() => onNavigate?.("sales", null, { openForm: true })}
          className="flex items-center gap-1.5 bg-ink text-paper text-sm px-4 py-2 rounded-md hover:bg-moss-dark transition-colors shrink-0"
        >
          <Plus size={15} /> New sale
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <button
          onClick={() => onNavigate?.("sales")}
          className="bg-card border border-line rounded-lg px-5 py-4 text-left hover:border-moss transition-colors"
        >
          <Receipt size={18} className="text-muted mb-2" />
          <p className="text-2xl font-mono tabular text-ink">
            {todayOrders ?? "—"}
          </p>
          <p className="text-xs text-muted mt-1">Orders placed today</p>
        </button>
        <button
          onClick={() => onNavigate?.("packaging")}
          className="bg-card border border-line rounded-lg px-5 py-4 text-left hover:border-moss transition-colors"
        >
          <PackageCheck size={18} className="text-muted mb-2" />
          <p className="text-2xl font-mono tabular text-ink">
            {pendingCount ?? "—"}
          </p>
          <p className="text-xs text-muted mt-1">
            Packages waiting to be packed
          </p>
        </button>
        <button
          onClick={() => onNavigate?.("inventory")}
          className="bg-card border border-line rounded-lg px-5 py-4 text-left hover:border-moss transition-colors"
        >
          <AlertTriangle size={18} className="text-muted mb-2" />
          <p className="text-2xl font-mono tabular text-ink">
            {lowStockCount ?? "—"}
          </p>
          <p className="text-xs text-muted mt-1">Items running low on stock</p>
        </button>
      </div>
    </div>
  );
}

function AdminDashboard({ onNavigate }) {
  const [summary, setSummary] = useState(null);
  const [pnl, setPnl] = useState(null);
  const [loading, setLoading] = useState(true);
  const [pnlLoading, setPnlLoading] = useState(true);
  const [error, setError] = useState(null);
  const [showSensitive, setShowSensitive] = useState(false);

  const [preset, setPreset] = useState("all");
  const [range, setRange] = useState({ from: "", to: "" });

  const handlePresetChange = (key) => {
    setPreset(key);
    const r = presetToRange(key);
    if (r) setRange(r);
  };

  const params =
    preset === "all"
      ? {}
      : { from: range.from || undefined, to: range.to || undefined };

  const load = useCallback(() => {
    setLoading(true);
    setPnlLoading(true);
    fetchSummary(params)
      .then(setSummary)
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
    fetchPnL(params)
      .then(setPnl)
      .finally(() => setPnlLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preset, range.from, range.to]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
        <div>
          <h1 className="font-display text-xl sm:text-2xl text-ink">
            Dashboard
          </h1>
          <p className="text-sm text-muted mt-1">
            Real-time snapshot of Zeno's books.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => setShowSensitive((value) => !value)}
            className="flex items-center gap-1.5 text-sm px-3 py-2 rounded-md border border-line text-muted hover:text-ink hover:border-moss transition-colors shrink-0"
            aria-label={
              showSensitive
                ? "Hide sensitive dashboard values"
                : "Reveal sensitive dashboard values"
            }
          >
            {showSensitive ? <EyeOff size={15} /> : <Eye size={15} />}
            {showSensitive ? "Hide" : "Reveal"}
          </button> 
           <button
            onClick={() =>
              downloadFile(exportAllUrl(params), "zeno-full-export.xlsx")
            }
            className="flex items-center gap-1.5 text-sm px-4 py-2 rounded-md border border-line text-muted hover:text-ink hover:border-moss transition-colors shrink-0"
          >
            <FileDown size={15} /> Export all
          </button>
          <DateRangeFilter
            preset={preset}
            range={range}
            onPresetChange={handlePresetChange}
            onRangeChange={setRange}
          />
        
        
        </div> 
      </div>

      {loading && <p className="text-sm text-muted">Loading ledger…</p>}
      {error && (
        <p className="text-sm text-clay">Couldn't load analytics: {error}</p>
      )}

      {summary && (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <KPICard
              label="Delivered revenue"
              value={Math.ceil(summary.totalDeliveredRevenue || 0)}
              tone="moss"
              masked={!showSensitive}
            />
            <KPICard
              label="Total expenses"
              value={Math.ceil(summary.totalExpenses || 0)}
              tone="clay"
              masked={!showSensitive}
            />
            <KPICard
              label="Net cash flow"
              value={Math.ceil(summary.netCashFlow || 0)}
              tone={summary.netCashFlow >= 0 ? "moss" : "clay"}
              masked={!showSensitive}
            />
            <KPICard
              label="Warehouse valuation"
              value={Math.ceil(summary.warehouseAssetValuation || 0)}
              masked={!showSensitive}
            />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="lg:col-span-2">
              <RevenueChart data={summary.monthlyRevenue} />
            </div>
            <ExpenseDonut data={summary.expenseBreakdown} />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <TopProductsChart data={summary.productPerformance} />

            <div className="bg-card border border-line rounded-lg px-5 py-4">
              <p className="text-xs uppercase tracking-wide text-muted mb-3">
                Product performance
              </p>
              <div className="space-y-0">
                {summary.productPerformance.length === 0 ? (
                  <p className="text-sm text-muted py-6 text-center">
                    No delivered sales yet.
                  </p>
                ) : (
                  summary.productPerformance.map((p) => (
                    <div
                      key={p.productId}
                      className="flex items-center justify-between py-2 ledger-rule last:border-0"
                    >
                      <div>
                        <p className="text-sm text-ink">{p.name}</p>
                        <p className="text-xs text-muted">
                          {p.unitsSold} units sold
                        </p>
                      </div>
                      <p className="font-mono text-sm tabular text-ink">
                        {showSensitive ? formatMoney(Math.ceil(p.revenue || 0)) : "••••••"}
                      </p>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>

          <PnLStatement
            pnl={pnl}
            loading={pnlLoading}
            rangeParams={params}
            masked={!showSensitive}
          />
        </>
      )}
    </div>
  );
}

export default function Dashboard({ onNavigate }) {
  const { isAdmin, user } = useAuth();
  return isAdmin ? (
    <AdminDashboard onNavigate={onNavigate} />
  ) : (
    <SimpleDashboard onNavigate={onNavigate} user={user} />
  );
}