import { useEffect, useState } from "react";
import { Search, Plus } from "lucide-react";
import StatusPulse from "./StatusPulse";
import { useAuth } from "../context/AuthContext";

const TITLES = {
  dashboard: "",
  sales: "",
  packaging: "",
  expenses: "",
  inventory: "",
  contacts: "",
  import: "",
  users: "",
};

function getTimeGreeting(date = new Date()) {
  const hour = date.getHours();
  if (hour >= 5 && hour < 7) return "शुभ बिहानी";
  if (hour >= 7 && hour < 12) return "शुभ बिहानी";
  if (hour >= 12 && hour < 14) return "शुभ मध्यान्ह";
  if (hour >= 14 && hour < 17) return "शुभ अपराह्न";
  if (hour >= 17 && hour < 21) return "शुभ सन्ध्या";
  return "शुभ रात्री";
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
    moon: "Clear night",
    cloud: "Cloudy",
    rain: "Rain",
    thunder: "Thunderstorm",
  };

  return (
    <span
      className="inline-flex items-center justify-center w-6 h-6 shrink-0 select-none"
      title={titleMap[type] || "Weather"}
      aria-label={titleMap[type] || "Weather"}
    >
      {type === "sun" && (
        <svg viewBox="0 0 24 24" className="w-5 h-5 zeno-hdr-sun" fill="none">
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
        <svg viewBox="0 0 24 24" className="w-5 h-5 zeno-hdr-moon" fill="none">
          <path
            d="M19.5 14.8A7.5 7.5 0 0 1 9.2 4.5a7.5 7.5 0 1 0 10.3 10.3Z"
            fill="#FBBF24"
          />
        </svg>
      )}

      {type === "cloud" && (
        <svg viewBox="0 0 24 24" className="w-5 h-5 zeno-hdr-cloud" fill="none">
          <path
            d="M6.8 18.5h10.7a3.8 3.8 0 0 0 .3-7.6 5.2 5.2 0 0 0-10-1.6A4.2 4.2 0 0 0 6.8 18.5Z"
            fill="#CBD5E1"
            stroke="#94A3B8"
            strokeWidth="1.3"
          />
        </svg>
      )}

      {type === "rain" && (
        <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none">
          <line
            x1="8"
            y1="5"
            x2="6.5"
            y2="19"
            stroke="#0284C7"
            strokeWidth="2"
            strokeLinecap="round"
            className="zeno-hdr-rain-1"
          />
          <line
            x1="13"
            y1="5"
            x2="11.5"
            y2="19"
            stroke="#0284C7"
            strokeWidth="2"
            strokeLinecap="round"
            className="zeno-hdr-rain-2"
          />
          <line
            x1="18"
            y1="5"
            x2="16.5"
            y2="19"
            stroke="#0284C7"
            strokeWidth="2"
            strokeLinecap="round"
            className="zeno-hdr-rain-3"
          />
        </svg>
      )}

      {type === "thunder" && (
        <svg viewBox="0 0 24 24" className="w-5 h-5 zeno-hdr-thunder" fill="none">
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

export default function Header({ view, onNavigate, onOpenSearch }) {
  const { isAdmin, user } = useAuth();
  const [greeting, setGreeting] = useState(() => getTimeGreeting());
  const [tick, setTick] = useState(0);
  const [greetingVisible, setGreetingVisible] = useState(true);
  const [showGreeting, setShowGreeting] = useState(true);

  const skyType = useLiveSkyIconType(tick);

  useEffect(() => {
    const interval = setInterval(() => {
      setGreeting(getTimeGreeting());
      setTick((t) => t + 1);
    }, 60000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    if (isAdmin) return;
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
  }, [isAdmin]);

  const displayName = getUserDisplayName(user);

  return (
    <div className="flex items-center justify-between mb-6 gap-2">
      <style>{`
        @keyframes zenoHdrSun {
          0%, 100% { transform: rotate(0deg) scale(1); }
          50% { transform: rotate(180deg) scale(1.06); }
        }
        .zeno-hdr-sun {
          transform-box: fill-box;
          transform-origin: center;
          animation: zenoHdrSun 12s ease-in-out infinite;
        }
        @keyframes zenoHdrMoon {
          0%, 100% { transform: rotate(-4deg) scale(1); }
          50% { transform: rotate(4deg) scale(1.05); }
        }
        .zeno-hdr-moon {
          transform-box: fill-box;
          transform-origin: center;
          animation: zenoHdrMoon 4.5s ease-in-out infinite;
        }
        @keyframes zenoHdrCloud {
          0%, 100% { transform: translateX(-1.5px); }
          50% { transform: translateX(1.5px); }
        }
        .zeno-hdr-cloud {
          transform-box: fill-box;
          transform-origin: center;
          animation: zenoHdrCloud 3.8s ease-in-out infinite;
        }
        @keyframes zenoHdrRain {
          0% { transform: translateY(-2px); opacity: 0.25; }
          60% { opacity: 1; }
          100% { transform: translateY(2.5px); opacity: 0; }
        }
        .zeno-hdr-rain-1 {
          transform-box: fill-box;
          transform-origin: center;
          animation: zenoHdrRain 1.1s linear infinite;
        }
        .zeno-hdr-rain-2 {
          transform-box: fill-box;
          transform-origin: center;
          animation: zenoHdrRain 1.1s linear 0.35s infinite;
        }
        .zeno-hdr-rain-3 {
          transform-box: fill-box;
          transform-origin: center;
          animation: zenoHdrRain 1.1s linear 0.7s infinite;
        }
        @keyframes zenoHdrThunder {
          0%, 100% { opacity: 1; transform: scale(1); }
          50% { opacity: 0.45; transform: scale(0.95); }
        }
        .zeno-hdr-thunder {
          transform-box: fill-box;
          transform-origin: center;
          animation: zenoHdrThunder 1.4s ease-in-out infinite;
        }
        .nepali-greeting-font {
          font-family: "Noto Sans Devanagari", "Mukta", "Hind", sans-serif;
          line-height: 1.45;
          padding-top: 1px;
          padding-bottom: 1px;
        }
        @media (max-width: 639px) {
          .zeno-mobile-liquid-search,
          .zeno-mobile-liquid-add {
            backdrop-filter: blur(20px) saturate(190%);
            -webkit-backdrop-filter: blur(20px) saturate(190%);
            border-radius: 999px;
            transition: transform 0.18s cubic-bezier(0.34, 1.56, 0.64, 1), background 0.2s ease, border-color 0.2s ease, box-shadow 0.2s ease;
          }
          .zeno-mobile-liquid-search {
            background: rgba(255, 255, 255, 0.45);
            border: 1px solid rgba(255, 255, 255, 0.65);
            box-shadow:
              0 2px 0 0 rgba(255, 255, 255, 0.80) inset,
              0 -1px 0 0 rgba(0, 0, 0, 0.06) inset,
              0 8px 24px rgba(0, 0, 0, 0.12);
          }
         .zeno-mobile-liquid-add {
  background: rgba(18, 18, 21, 0.85);
  border: 1px solid rgba(255, 255, 255, 0.25);
  box-shadow:
    0 1.5px 0 0 rgba(255, 255, 255, 0.32) inset,
    0 -1px 0 0 rgba(0, 0, 0, 0.3) inset,
    0 8px 24px rgba(0, 0, 0, 0.18);
}
          .zeno-mobile-liquid-search:active,
          .zeno-mobile-liquid-add:active {
            transform: scale(0.92);
            transition-duration: 0.08s;
          }
        }
        @media (prefers-reduced-transparency: reduce) {
          .zeno-mobile-liquid-search {
            background: rgba(255, 255, 255, 0.92);
            backdrop-filter: none;
            -webkit-backdrop-filter: none;
          }
          .zeno-mobile-liquid-add {
            background: rgba(24, 24, 27, 0.96);
            backdrop-filter: none;
            -webkit-backdrop-filter: none;
          }
        }
        @media (prefers-reduced-motion: reduce) {
          .zeno-hdr-sun,
          .zeno-hdr-moon,
          .zeno-hdr-cloud,
          .zeno-hdr-rain-1,
          .zeno-hdr-rain-2,
          .zeno-hdr-rain-3,
          .zeno-hdr-thunder,
          .zeno-mobile-liquid-search,
          .zeno-mobile-liquid-add {
            animation: none;
            transition-duration: 0.01ms !important;
          }
        }
      `}</style>

      <div className="flex items-center gap-2 min-w-0">
        <p className="text-xs text-muted uppercase tracking-wide truncate">
          {TITLES[view] || ""}
        </p>
        {isAdmin ? (
          <StatusPulse
            onNavigate={onNavigate}
            username={
              user?.name ||
              user?.fullName ||
              user?.username ||
              (typeof user?.email === "string"
                ? user.email.split("@")[0]
                : "")
            }
          />
        ) : (
          showGreeting && (
            <span
              className={`nepali-greeting-font inline-flex items-center gap-1.5 text-sm font-bold text-ink truncate transition-all duration-500 ease-out ${
                greetingVisible
                  ? "opacity-100 translate-y-0"
                  : "opacity-0 -translate-y-1.5 pointer-events-none"
              }`}
            >
              <span className="truncate">
                {greeting}, {displayName}
              </span>
              <AnimatedSkyIcon type={skyType} />
            </span>
          )
        )}
      </div>

      <div
        className={
          view === "sales" || view === "expenses" || view === "dashboard" || view === "packaging" || view === "inventory" || view === "contacts" || view === "import" || view === "users"
            ? "fixed top-4 right-4 sm:right-6 z-[9999] flex items-center gap-2 shrink-0"
            : "flex items-center gap-2 shrink-0"
        }
      >
        <button
          type="button"
          onClick={onOpenSearch}
          aria-label="Search everything"
          className="zeno-mobile-liquid-search inline-flex items-center justify-center gap-2 text-sm font-medium text-ink sm:text-muted bg-transparent sm:bg-paper/80 sm:border sm:border-line sm:rounded-lg w-9 h-9 sm:w-auto sm:h-9 p-0 sm:px-3 hover:border-moss hover:text-ink transition-colors shrink-0 cursor-pointer"
        >
          <Search className="w-4 h-4 shrink-0" />
          <span className="hidden lg:inline leading-none">Search everything…</span>
          <kbd className="hidden lg:inline-flex items-center text-[10px] leading-none bg-paper border border-line rounded px-1.5 py-1 text-muted">
            ⌘K
          </kbd>
        </button>

        <button
          type="button"
          onClick={() => onNavigate("sales", null, { openForm: true })}
          aria-label="New sale"
          className="zeno-mobile-liquid-add inline-flex items-center justify-center gap-1.5 bg-transparent sm:bg-ink text-paper text-sm font-medium w-9 h-9 sm:w-auto sm:h-9 p-0 sm:px-3.5 rounded-full sm:rounded-lg hover:bg-moss-dark transition-colors sm:shadow-xs shrink-0 cursor-pointer"
        >
          <Plus className="w-4 h-4 shrink-0" />
          <span className="hidden sm:inline leading-none">New sale</span>
        </button>
      </div>
    </div>
  );
}