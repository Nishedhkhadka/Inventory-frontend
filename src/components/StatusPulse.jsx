import { useEffect, useState } from "react";
import { Sparkles } from "lucide-react";
import { fetchPendingPackaging } from "../api/packaging";
import { fetchProducts } from "../api/products";
import { fetchSummary } from "../api/analytics";
import { fetchSales } from "../api/sales";
import { groupPendingPackages } from "../utils/packaging";

const REFRESH_MS = 60000;
const ROTATE_MS = 9000;
const GREETING_MS = 3500;

function todayStr() {
  return new Date().toISOString().slice(0, 10);
}

function startOfWeekStr() {
  const date = new Date();
  const day = (date.getDay() + 6) % 7;
  date.setHours(0, 0, 0, 0);
  date.setDate(date.getDate() - day);
  return date.toISOString().slice(0, 10);
}

function startOfMonthStr() {
  const date = new Date();
  date.setDate(1);
  date.setHours(0, 0, 0, 0);
  return date.toISOString().slice(0, 10);
}

function getTimeOfDayGreeting(username) {
  const hour = new Date().getHours();
  const displayName = username ? `, ${username}` : "";

  if (hour >= 5 && hour < 12) {
    return {
      text: `Good morning${displayName}`,
      period: "morning",
    };
  }
  if (hour >= 12 && hour < 17) {
    return {
      text: `Good afternoon${displayName}`,
      period: "afternoon",
    };
  }
  if (hour >= 17 && hour < 21) {
    return {
      text: `Good evening${displayName}`,
      period: "evening",
    };
  }
  return {
    text: `Good night${displayName}`,
    period: "night",
  };
}

// Maps WMO weather codes + time of day to:
// "rain" | "cloud" | "half-cloud" | "sun" | "moon-stars"
function resolveSkyIconType(weatherCode, hour = new Date().getHours()) {
  const isDaytime = hour >= 6 && hour < 18;

  if (typeof weatherCode === "number") {
    if (
      (weatherCode >= 51 && weatherCode <= 67) ||
      (weatherCode >= 80 && weatherCode <= 82) ||
      weatherCode >= 95
    ) {
      return "rain";
    }
    if (weatherCode === 3 || weatherCode === 45 || weatherCode === 48) {
      return "cloud";
    }
    if (weatherCode === 1 || weatherCode === 2) {
      return "half-cloud";
    }
    if (weatherCode === 0) {
      return isDaytime ? "sun" : "moon-stars";
    }
  }

  return isDaytime ? "sun" : "moon-stars";
}

function useLiveSkyIconType(tick) {
  const [skyType, setSkyType] = useState(() =>
    resolveSkyIconType(null, new Date().getHours()),
  );
  const [weatherCode, setWeatherCode] = useState(null);

  useEffect(() => {
    setSkyType(resolveSkyIconType(weatherCode, new Date().getHours()));
  }, [weatherCode, tick]);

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
        <svg viewBox="0 0 24 24" className="w-5 h-5 zeno-pulse-sun" fill="none">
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
            className="zeno-pulse-moon"
          />
          <circle
            cx="17.5"
            cy="5.5"
            r="1.4"
            fill="#F59E0B"
            className="zeno-pulse-star-1"
          />
          <circle
            cx="20.5"
            cy="9"
            r="1.1"
            fill="#F59E0B"
            className="zeno-pulse-star-2"
          />
        </svg>
      )}

      {type === "half-cloud" && (
        <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none">
          <g className="zeno-pulse-sun">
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
            className="zeno-pulse-cloud"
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
            className="zeno-pulse-cloud"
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
            stroke="#0284C7"
            strokeWidth="1.8"
            strokeLinecap="round"
            className="zeno-pulse-rain-1"
          />
          <line
            x1="12.5"
            y1="17.5"
            x2="11.5"
            y2="21"
            stroke="#0284C7"
            strokeWidth="1.8"
            strokeLinecap="round"
            className="zeno-pulse-rain-2"
          />
          <line
            x1="16.5"
            y1="17.5"
            x2="15.5"
            y2="21"
            stroke="#0284C7"
            strokeWidth="1.8"
            strokeLinecap="round"
            className="zeno-pulse-rain-3"
          />
        </svg>
      )}
    </span>
  );
}

export default function StatusPulse({ onNavigate, username }) {
  const [insights, setInsights] = useState([]);
  const [attention, setAttention] = useState(false);
  const [index, setIndex] = useState(0);
  const [animating, setAnimating] = useState(false);
  const [greetingElapsed, setGreetingElapsed] = useState(false);
  const [greetingDone, setGreetingDone] = useState(false);
  const [tick, setTick] = useState(0);
  const [greeting] = useState(() => getTimeOfDayGreeting(username));

  const skyType = useLiveSkyIconType(tick);

  useEffect(() => {
    const interval = setInterval(() => {
      setTick((t) => t + 1);
    }, 60000);
    return () => clearInterval(interval);
  }, []);

  // 1. Mark minimum greeting duration complete
  useEffect(() => {
    const timer = setTimeout(() => {
      setGreetingElapsed(true);
    }, GREETING_MS);
    return () => clearTimeout(timer);
  }, []);

  // 2. Only transition out of greeting once BOTH timer elapsed AND insights are ready (prevents any blank gap)
  useEffect(() => {
    if (!greetingElapsed || insights.length === 0 || greetingDone) return;

    setAnimating(true);
    const fadeTimer = setTimeout(() => {
      setGreetingDone(true);
      setAnimating(false);
    }, 220);

    return () => clearTimeout(fadeTimer);
  }, [greetingElapsed, insights.length, greetingDone]);

  useEffect(() => {
    let cancelled = false;

    const load = () => {
      const today = todayStr();
      const thisWeekFrom = startOfWeekStr();
      const thisMonthFrom = startOfMonthStr();
      const thirtyDaysAgo = new Date();
      thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
      const thirtyDaysAgoStr = thirtyDaysAgo.toISOString().slice(0, 10);

      Promise.all([
        fetchPendingPackaging(),
        fetchProducts({ lowStockOnly: true }),
        fetchProducts({}),
        fetchSummary({ from: thisWeekFrom, to: today }),
        fetchSummary({ from: thisMonthFrom, to: today }),
        fetchSummary({ from: thirtyDaysAgoStr, to: today }),
        fetchSales({ status: "Returned", from: thisMonthFrom, to: today }),
        fetchSales({ status: "Transit" }),
      ])
        .then(
          ([
            pending,
            lowStock,
            allProducts,
            thisWeekSummary,
            thisMonthSummary,
            thirtyDaySummary,
            returnedSales,
            transitSales,
          ]) => {
            if (cancelled) return;

            const pendingPackages = groupPendingPackages(pending);
            const topWeekProduct = thisWeekSummary?.productPerformance?.[0];
            const topMonthProduct = thisMonthSummary?.productPerformance?.[0];
            const returnedThisMonth =
              returnedSales?.total ?? returnedSales?.data?.length ?? 0;
            const items = [];

            if (pendingPackages.length > 0) {
              items.push({
                text: `${pendingPackages.length} package${pendingPackages.length === 1 ? "" : "s"} waiting to be packed`,
                urgent: true,
                target: "packaging",
              });
            }

            const transitList = transitSales?.data || transitSales || [];
            const now = new Date();
            const staleTransitCount = transitList.filter((sale) => {
              const orderDateVal = sale.orderDate || sale.createdAt;
              if (!orderDateVal) return false;
              const diffTime = now - new Date(orderDateVal);
              const diffDays = diffTime / (1000 * 60 * 60 * 24);
              return diffDays >= 7;
            }).length;

            if (staleTransitCount > 0) {
              items.push({
                text: `${staleTransitCount} order${staleTransitCount === 1 ? "" : "s"} still in transit since 7+ days`,
                urgent: true,
                target: "sales",
                navState: { status: "Transit" },
              });
            }

            if (lowStock.length > 0) {
              items.push({
                text: `${lowStock.length} item${lowStock.length === 1 ? "" : "s"} running low on stock`,
                urgent: true,
                target: "inventory",
                navState: { lowStockOnly: true },
              });
            }

            if (topWeekProduct && topWeekProduct.unitsSold > 0) {
              const matchedProd = (allProducts || []).find(
                (p) =>
                  p._id === topWeekProduct.productId ||
                  p.name === topWeekProduct.name,
              );
              if (matchedProd) {
                const currentStock = Number(matchedProd.currentStock) || 0;
                const dailyVelocity = (Number(topWeekProduct.unitsSold) || 0) / 7;
                if (dailyVelocity > 0) {
                  const daysRemaining = Math.round(currentStock / dailyVelocity);
                  if (daysRemaining <= 10 && daysRemaining >= 0) {
                    items.push({
                      text: `Fast mover alert: ${topWeekProduct.name} has ~${daysRemaining} day${daysRemaining === 1 ? "" : "s"} of stock left`,
                      urgent: true,
                      target: "inventory",
                      navState: {
                        search: matchedProd.name || topWeekProduct.name,
                      },
                    });
                  }
                }
              }
            }

            const soldProductIds = new Set(
              (thirtyDaySummary?.productPerformance || []).map(
                (p) => p.productId || p.name,
              ),
            );
            const slowMovers = (allProducts || []).filter(
              (p) =>
                (Number(p.currentStock) || 0) > 0 &&
                !soldProductIds.has(p._id) &&
                !soldProductIds.has(p.name),
            );
            if (slowMovers.length > 0) {
              items.push({
                text: `${slowMovers.length} slow-moving item${slowMovers.length === 1 ? "" : "s"} with zero sales in 30 days`,
                urgent: false,
                target: "inventory",
              });
            }

            if (topWeekProduct?.name) {
              items.push({
                text: `Top sales this week: ${topWeekProduct.name} (${topWeekProduct.unitsSold ?? 0} sold)`,
                urgent: false,
                target: "sales",
              });
            }
            if (topMonthProduct?.name) {
              items.push({
                text: `Top sales this month: ${topMonthProduct.name} (${topMonthProduct.unitsSold ?? 0} sold)`,
                urgent: false,
                target: "sales",
              });
            }
            if (returnedThisMonth > 0) {
              items.push({
                text: `${returnedThisMonth} returned ${returnedThisMonth === 1 ? "product" : "products"} this month`,
                urgent: false,
                target: "sales",
                navState: { status: "Returned" },
              });
            }
            if (items.length === 0) {
              items.push({
                text: "All caught up — nothing urgent right now",
                urgent: false,
                target: null,
              });
            }

            setInsights(items);
            setAttention(items.some((i) => i.urgent));
            setIndex(0);
          },
        )
        .catch(() => {
          if (!cancelled) {
            setInsights([
              {
                text: "All caught up — nothing urgent right now",
                urgent: false,
                target: null,
              },
            ]);
          }
        });
    };

    load();
    const refreshTimer = setInterval(load, REFRESH_MS);
    return () => {
      cancelled = true;
      clearInterval(refreshTimer);
    };
  }, []);

  useEffect(() => {
    if (!greetingDone || insights.length < 2) return;
    const rotateTimer = setInterval(() => {
      setAnimating(true);
      setTimeout(() => {
        setIndex((i) => (i + 1) % insights.length);
        setAnimating(false);
      }, 220);
    }, ROTATE_MS);
    return () => clearInterval(rotateTimer);
  }, [greetingDone, insights.length]);

  const showGreeting = !greetingDone;

  const current = showGreeting
    ? { text: greeting.text, urgent: false, target: null, navState: null }
    : insights[index] || {
        text: "All caught up — nothing urgent right now",
        urgent: false,
        target: null,
      };

  const handleClick = () => {
    if (current?.target && onNavigate) {
      onNavigate(current.target, null, current.navState);
    }
  };

  return (
    <>
      <style>{`
        @keyframes smoothScroll {
          0%, 10% { transform: translateX(0); }
          90%, 100% { transform: translateX(calc(-100% + 110px)); }
        }
        @keyframes zenoPulseSun {
          from { transform: rotate(0deg); }
          to { transform: rotate(360deg); }
        }
        .zeno-pulse-sun {
          transform-box: fill-box;
          transform-origin: center;
          animation: zenoPulseSun 10s linear infinite;
        }
        @keyframes zenoPulseMoon {
          0%, 100% { transform: rotate(-6deg); }
          50% { transform: rotate(6deg); }
        }
        .zeno-pulse-moon {
          transform-box: fill-box;
          transform-origin: center;
          animation: zenoPulseMoon 4s ease-in-out infinite;
        }
        @keyframes zenoPulseStar {
          0%, 100% { opacity: 0.35; transform: scale(0.85); }
          50% { opacity: 1; transform: scale(1.15); }
        }
        .zeno-pulse-star-1 {
          transform-box: fill-box;
          transform-origin: center;
          animation: zenoPulseStar 2s ease-in-out infinite;
        }
        .zeno-pulse-star-2 {
          transform-box: fill-box;
          transform-origin: center;
          animation: zenoPulseStar 2s ease-in-out 0.9s infinite;
        }
        @keyframes zenoPulseCloud {
          0%, 100% { transform: translateX(-1px); }
          50% { transform: translateX(1.5px); }
        }
        .zeno-pulse-cloud {
          transform-box: fill-box;
          transform-origin: center;
          animation: zenoPulseCloud 3.6s ease-in-out infinite;
        }
        @keyframes zenoPulseRain {
          0% { transform: translateY(-2px); opacity: 0.2; }
          60% { opacity: 1; }
          100% { transform: translateY(2.5px); opacity: 0; }
        }
        .zeno-pulse-rain-1 {
          transform-box: fill-box;
          transform-origin: center;
          animation: zenoPulseRain 1.1s linear infinite;
        }
        .zeno-pulse-rain-2 {
          transform-box: fill-box;
          transform-origin: center;
          animation: zenoPulseRain 1.1s linear 0.35s infinite;
        }
        .zeno-pulse-rain-3 {
          transform-box: fill-box;
          transform-origin: center;
          animation: zenoPulseRain 1.1s linear 0.7s infinite;
        }
        @media (prefers-reduced-motion: reduce) {
          .zeno-pulse-sun,
          .zeno-pulse-moon,
          .zeno-pulse-star-1,
          .zeno-pulse-star-2,
          .zeno-pulse-cloud,
          .zeno-pulse-rain-1,
          .zeno-pulse-rain-2,
          .zeno-pulse-rain-3 {
            animation: none;
          }
        }
        @media (max-width: 639px) {
          .mobile-scroll-text {
            display: inline-block;
            white-space: nowrap;
            animation: smoothScroll 9s ease-in-out infinite alternate;
          }
          .mobile-scroll-container {
            overflow: hidden;
            display: inline-block;
            width: 100%;
          }
        }
        .apple-transition {
          transition: opacity 0.22s ease-in-out;
        }
      `}</style>
      <button
        type="button"
        onClick={handleClick}
        className={`flex items-center gap-1.5 text-xs rounded-full border px-3 py-1 transition-all duration-300 font-medium shadow-sm cursor-pointer hover:opacity-80 shrink-0 min-w-0 max-w-[250px] sm:max-w-none sm:w-auto ${
          !showGreeting && attention
            ? " bg-amber-50 text-amber-700 border-amber-200"
            : "border-emerald-500 bg-emerald-50 text-emerald-900"
        }`}
        title={showGreeting ? greeting.text : "Click to view details"}
      >
        {!showGreeting && <Sparkles size={11} className="shrink-0 mb-0.5" />}
        <span className="mobile-scroll-container sm:max-w-none sm:overflow-visible sm:truncate min-w-0">
          <span
            className={`${
              showGreeting ? "" : "mobile-scroll-text"
            } sm:animate-none sm:whitespace-nowrap sm:truncate inline-flex items-center gap-1.5 apple-transition ${
              animating ? "opacity-0" : "opacity-100"
            }`}
          >
            <span className="truncate">{current.text}</span>
            {showGreeting && <AnimatedSkyIcon type={skyType} />}
          </span>
        </span>
      </button>
    </>
  );
}
