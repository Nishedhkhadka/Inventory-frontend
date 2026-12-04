import { useEffect, useRef, useState } from "react";
import { Sparkles } from "lucide-react";
import { fetchPendingPackaging } from "../api/packaging";
import { fetchProducts } from "../api/products";
import { fetchSummary } from "../api/analytics";
import { fetchSales } from "../api/sales";
import { groupPendingPackages } from "../utils/packaging";

const REFRESH_MS = 60000;
const SHORT_ITEM_MS = 3800;
const GREETING_MS = 3500;
const SCROLL_MS_PER_PX = 55;
const HOLD_START_MS = 1200;
const HOLD_END_MS = 600;
const FADE_MS = 450;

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

function getTimeOfDayGreeting() {
  const hour = new Date().getHours();

  if (hour >= 5 && hour < 7) {
    return { text: "शुभ बिहानी", period: "early-morning" };
  }
  if (hour >= 7 && hour < 12) {
    return { text: "शुभ बिहानी", period: "morning" };
  }
  if (hour >= 12 && hour < 14) {
    return { text: "शुभ मध्यान्ह", period: "midday" };
  }
  if (hour >= 14 && hour < 17) {
    return { text: "शुभ अपराह्न", period: "afternoon" };
  }
  if (hour >= 17 && hour < 21) {
    return { text: "शुभ सन्ध्या", period: "evening" };
  }
  return { text: "शुभ रात्री", period: "night" };
}

// Maps WMO weather codes + time of day to a single icon type:
// "thunder" | "rain" | "cloud" | "sun" | "moon"
function resolveSkyIconType(weatherCode, hour = new Date().getHours()) {
  const isDaytime = hour >= 6 && hour < 18;

  if (typeof weatherCode === "number") {
    if (weatherCode >= 95) {
      return "thunder";
    }
    if (
      (weatherCode >= 51 && weatherCode <= 67) ||
      (weatherCode >= 80 && weatherCode <= 82)
    ) {
      return "rain";
    }
    if (
      weatherCode === 1 ||
      weatherCode === 2 ||
      weatherCode === 3 ||
      weatherCode === 45 ||
      weatherCode === 48
    ) {
      return "cloud";
    }
    if (weatherCode === 0) {
      return isDaytime ? "sun" : "moon";
    }
  }

  return isDaytime ? "sun" : "moon";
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
    moon: "Clear night",
    cloud: "Cloudy",
    rain: "Rain",
    thunder: "Thunderstorm",
  };

  return (
    <span
      className="inline-flex items-center justify-center w-4 h-4 shrink-0 select-none"
      title={titleMap[type] || "Weather"}
      aria-label={titleMap[type] || "Weather"}
    >
      {type === "sun" && (
        <svg viewBox="0 0 24 24" className="w-4 h-4 zeno-pulse-sun" fill="none">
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

      {type === "moon" && (
        <svg viewBox="0 0 24 24" className="w-4 h-4 zeno-pulse-moon" fill="none">
          <path
            d="M19.5 14.8A7.5 7.5 0 0 1 9.2 4.5a7.5 7.5 0 1 0 10.3 10.3Z"
            fill="#FBBF24"
          />
        </svg>
      )}

      {type === "cloud" && (
        <svg viewBox="0 0 24 24" className="w-4 h-4 zeno-pulse-cloud" fill="none">
          <path
            d="M6.8 18.5h10.7a3.8 3.8 0 0 0 .3-7.6 5.2 5.2 0 0 0-10-1.6A4.2 4.2 0 0 0 6.8 18.5Z"
            fill="#CBD5E1"
            stroke="#94A3B8"
            strokeWidth="1.3"
          />
        </svg>
      )}

      {type === "rain" && (
        <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none">
          <line
            x1="8"
            y1="5"
            x2="6.5"
            y2="19"
            stroke="#0284C7"
            strokeWidth="2"
            strokeLinecap="round"
            className="zeno-pulse-rain-1"
          />
          <line
            x1="13"
            y1="5"
            x2="11.5"
            y2="19"
            stroke="#0284C7"
            strokeWidth="2"
            strokeLinecap="round"
            className="zeno-pulse-rain-2"
          />
          <line
            x1="18"
            y1="5"
            x2="16.5"
            y2="19"
            stroke="#0284C7"
            strokeWidth="2"
            strokeLinecap="round"
            className="zeno-pulse-rain-3"
          />
        </svg>
      )}

      {type === "thunder" && (
        <svg viewBox="0 0 24 24" className="w-4 h-4 zeno-pulse-thunder" fill="none">
          <path
            d="M13.5 2L5 13.5h6.5L10.5 22 19 10.5h-6.5L13.5 2Z"
            fill="#F59E0B"
            stroke="#D97706"
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
        </svg>
      )}
    </span>
  );
}

export default function StatusPulse({ onNavigate }) {
  const [insights, setInsights] = useState([]);
  const [attention, setAttention] = useState(false);
  const [index, setIndex] = useState(0);
  const [animating, setAnimating] = useState(false);
  const [greetingElapsed, setGreetingElapsed] = useState(false);
  const [greetingDone, setGreetingDone] = useState(false);
  const [tick, setTick] = useState(0);
  const [greeting] = useState(() => getTimeOfDayGreeting());
  const [scrollDistance, setScrollDistance] = useState(0);

  const containerRef = useRef(null);
  const textRef = useRef(null);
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

  // 2. Only transition out of greeting once BOTH timer elapsed AND insights are ready
  useEffect(() => {
    if (!greetingElapsed || insights.length === 0 || greetingDone) return;

    setAnimating(true);
    const fadeTimer = setTimeout(() => {
      setGreetingDone(true);
      setAnimating(false);
    }, FADE_MS);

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

  const showGreeting = !greetingDone;

  const current = showGreeting
    ? { text: greeting.text, urgent: false, target: null, navState: null }
    : insights[index] || {
        text: "All caught up — nothing urgent right now",
        urgent: false,
        target: null,
      };

  useEffect(() => {
    if (showGreeting) {
      setScrollDistance(0);
      return;
    }

    const measure = () => {
      const container = containerRef.current;
      const textEl = textRef.current;
      if (!container || !textEl) return;
      const overflow = Math.ceil(textEl.scrollWidth - container.clientWidth);
      setScrollDistance(overflow > 2 ? overflow : 0);
    };

    const rafId = requestAnimationFrame(measure);
    window.addEventListener("resize", measure);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("resize", measure);
    };
  }, [showGreeting, index, current.text, animating]);

  const scrollMs =
    scrollDistance > 0 ? Math.max(2400, scrollDistance * SCROLL_MS_PER_PX) : 0;
  const totalAnimMs =
    scrollDistance > 0 ? HOLD_START_MS + scrollMs + HOLD_END_MS : 0;

  useEffect(() => {
    if (!greetingDone || insights.length < 2) return;

    const totalVisibleMs =
      scrollDistance > 0 ? totalAnimMs : SHORT_ITEM_MS;

    const fadeOutTimer = setTimeout(() => {
      setAnimating(true);
    }, totalVisibleMs);

    const nextItemTimer = setTimeout(() => {
      setIndex((i) => (i + 1) % insights.length);
      setAnimating(false);
    }, totalVisibleMs + FADE_MS);

    return () => {
      clearTimeout(fadeOutTimer);
      clearTimeout(nextItemTimer);
    };
  }, [greetingDone, insights.length, index, scrollDistance, totalAnimMs]);

  const handleClick = () => {
    if (current?.target && onNavigate) {
      onNavigate(current.target, null, current.navState);
    }
  };

  const holdStartPct =
    totalAnimMs > 0 ? ((HOLD_START_MS / totalAnimMs) * 100).toFixed(2) : "0";
  const scrollEndPct =
    totalAnimMs > 0
      ? (((HOLD_START_MS + scrollMs) / totalAnimMs) * 100).toFixed(2)
      : "100";

  return (
    <>
      <style>{`
        @keyframes lightboardEndOnArrival {
          0%, ${holdStartPct}% {
            transform: translateX(0);
          }
          ${scrollEndPct}%, 100% {
            transform: translateX(calc(var(--scroll-distance, 0px) * -1));
          }
        }
        @keyframes zenoPulseSun {
          0%, 100% { transform: rotate(0deg) scale(1); }
          50% { transform: rotate(180deg) scale(1.06); }
        }
        .zeno-pulse-sun {
          transform-box: fill-box;
          transform-origin: center;
          animation: zenoPulseSun 12s ease-in-out infinite;
        }
        @keyframes zenoPulseMoon {
          0%, 100% { transform: rotate(-4deg) scale(1); }
          50% { transform: rotate(4deg) scale(1.05); }
        }
        .zeno-pulse-moon {
          transform-box: fill-box;
          transform-origin: center;
          animation: zenoPulseMoon 4.5s ease-in-out infinite;
        }
        @keyframes zenoPulseCloud {
          0%, 100% { transform: translateX(-1.5px); }
          50% { transform: translateX(1.5px); }
        }
        .zeno-pulse-cloud {
          transform-box: fill-box;
          transform-origin: center;
          animation: zenoPulseCloud 3.8s ease-in-out infinite;
        }
        @keyframes zenoPulseRain {
          0% { transform: translateY(-2px); opacity: 0.25; }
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
        @keyframes zenoPulseThunder {
          0%, 100% { opacity: 1; transform: scale(1); }
          50% { opacity: 0.45; transform: scale(0.95); }
        }
        .zeno-pulse-thunder {
          transform-box: fill-box;
          transform-origin: center;
          animation: zenoPulseThunder 1.4s ease-in-out infinite;
        }
        .nepali-greeting-font {
          font-family: "Noto Sans Devanagari", "Mukta", "Hind", sans-serif;
          line-height: 1.45;
          padding-top: 1px;
          padding-bottom: 1px;
        }
        @media (prefers-reduced-motion: reduce) {
          .zeno-pulse-sun,
          .zeno-pulse-moon,
          .zeno-pulse-cloud,
          .zeno-pulse-rain-1,
          .zeno-pulse-rain-2,
          .zeno-pulse-rain-3,
          .zeno-pulse-thunder,
          .lightboard-scroll-active {
            animation: none !important;
            transform: none !important;
          }
        }
        .lightboard-container {
          overflow: hidden;
          display: inline-flex;
          align-items: center;
          width: 100%;
          min-width: 0;
        }
        .lightboard-text {
          display: inline-flex;
          align-items: center;
          white-space: nowrap;
          will-change: transform;
        }
        .lightboard-scroll-active {
          animation: lightboardEndOnArrival var(--scroll-duration, 4s) ease-in-out 1 forwards;
        }
        .apple-transition {
          transition: opacity 0.45s ease-in-out;
        }
      `}</style>
      <button
        type="button"
        onClick={handleClick}
        className={`flex items-center gap-1.5 min-h-7 py-1 text-xs rounded-full border px-3 transition-all duration-500 ease-in-out font-medium shadow-sm cursor-pointer hover:opacity-80 shrink-0 min-w-0 max-w-[190px] sm:max-w-[280px] md:max-w-[340px] ${
          !showGreeting && attention
            ? " bg-amber-50 text-amber-700 border-amber-200"
            : "border-emerald-500 bg-emerald-50 text-emerald-900"
        }`}
        title={showGreeting ? greeting.text : current.text}
      >
        {!showGreeting && <Sparkles size={11} className="shrink-0" />}
        <span ref={containerRef} className="lightboard-container">
          <span
            ref={textRef}
            key={showGreeting ? "greeting" : `${index}-${scrollDistance}`}
            style={
              !showGreeting && scrollDistance > 0
                ? {
                    "--scroll-distance": `${scrollDistance}px`,
                    "--scroll-duration": `${totalAnimMs}ms`,
                  }
                : undefined
            }
            className={`${
              showGreeting
                ? "nepali-greeting-font truncate"
                : `lightboard-text leading-none ${scrollDistance > 0 ? "lightboard-scroll-active" : ""}`
            } inline-flex items-center gap-1.5 apple-transition ${
              animating ? "opacity-0" : "opacity-100"
            }`}
          >
            <span>{current.text}</span>
            {showGreeting && <AnimatedSkyIcon type={skyType} />}
          </span>
        </span>
      </button>
    </>
  );
}