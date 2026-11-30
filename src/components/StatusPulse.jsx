import { useEffect, useState } from "react";
import { Sparkles, Sun, Sunset, MoonStar } from "lucide-react";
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

export default function StatusPulse({ onNavigate, username }) {
  const [insights, setInsights] = useState([]);
  const [attention, setAttention] = useState(false);
  const [index, setIndex] = useState(0);
  const [animating, setAnimating] = useState(false);
  const [greetingElapsed, setGreetingElapsed] = useState(false);
  const [greetingDone, setGreetingDone] = useState(false);
  const [greeting] = useState(() => getTimeOfDayGreeting(username));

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

  const renderLeadingIcon = () => {
    if (!showGreeting) {
      return <Sparkles size={11} className="shrink-0 mb-0.5" />;
    }

    if (greeting.period === "morning") {
      return (
        <Sun
          size={12}
          className="shrink-0 text-amber-500 animate-spin"
          style={{ animationDuration: "10s" }}
        />
      );
    }
    if (greeting.period === "afternoon") {
      return <Sun size={12} className="shrink-0 text-amber-500 animate-pulse" />;
    }
    if (greeting.period === "evening") {
      return (
        <Sunset size={12} className="shrink-0 text-orange-500 animate-pulse" />
      );
    }
    return (
      <MoonStar size={12} className="shrink-0 text-indigo-500 animate-pulse" />
    );
  };

  return (
    <>
      <style>{`
        @keyframes smoothScroll {
          0%, 10% { transform: translateX(0); }
          90%, 100% { transform: translateX(calc(-100% + 110px)); }
        }
        @keyframes handWave {
          0% { transform: rotate(0deg); }
          15% { transform: rotate(18deg); }
          30% { transform: rotate(-10deg); }
          45% { transform: rotate(16deg); }
          60% { transform: rotate(-6deg); }
          75% { transform: rotate(12deg); }
          100% { transform: rotate(0deg); }
        }
        .wave-hand {
          display: inline-block;
          transform-origin: 70% 70%;
          animation: handWave 1.6s ease-in-out infinite;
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
        className={`flex items-center gap-1.5 text-xs rounded-full border px-3 py-1 transition-all duration-300 font-medium shadow-sm cursor-pointer hover:opacity-80 shrink-0 w-[195px] sm:w-auto ${
          !showGreeting && attention
            ? " bg-amber-50 text-amber-700 border-amber-200"
            : "border-emerald-500 bg-emerald-50 text-emerald-900"
        }`}
        title={showGreeting ? greeting.text : "Click to view details"}
      >
        {renderLeadingIcon()}
        <span className="mobile-scroll-container sm:max-w-none sm:overflow-visible sm:truncate">
          <span
            className={`mobile-scroll-text sm:animate-none sm:whitespace-normal sm:truncate inline-flex items-center gap-1 apple-transition ${
              animating ? "opacity-0" : "opacity-100"
            }`}
          >
            <span>{current.text}</span>
            {showGreeting && (
              <span className="wave-hand" aria-hidden="true">
                👋
              </span>
            )}
          </span>
        </span>
      </button>
    </>
  );
}