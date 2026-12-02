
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
      className="inline-flex items-center justify-center w-7 h-7 shrink-0 select-none"
      title={titleMap[type] || "Weather"}
      aria-label={titleMap[type] || "Weather"}
    >
      {type === "sun" && (
        <svg viewBox="0 0 24 24" className="w-6 h-6 zeno-hdr-sun" fill="none">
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
        <svg viewBox="0 0 24 24" className="w-6 h-6" fill="none">
          <path
            d="M19.5 14.8A7.5 7.5 0 0 1 9.2 4.5a7.5 7.5 0 1 0 10.3 10.3Z"
            fill="#FBBF24"
            className="zeno-hdr-moon"
          />
          <circle
            cx="17.5"
            cy="5.5"
            r="1.3"
            fill="#F59E0B"
            className="zeno-hdr-star-1"
          />
          <circle
            cx="20.5"
            cy="9"
            r="1"
            fill="#F59E0B"
            className="zeno-hdr-star-2"
          />
        </svg>
      )}

      {type === "half-cloud" && (
        <svg viewBox="0 0 24 24" className="w-6 h-6" fill="none">
          <g className="zeno-hdr-sun">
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
            className="zeno-hdr-cloud"
          />
        </svg>
      )}

      {type === "cloud" && (
        <svg viewBox="0 0 24 24" className="w-6 h-6" fill="none">
          <path
            d="M6.8 18.5h10.7a3.8 3.8 0 0 0 .3-7.6 5.2 5.2 0 0 0-10-1.6A4.2 4.2 0 0 0 6.8 18.5Z"
            fill="#CBD5E1"
            stroke="#94A3B8"
            strokeWidth="1.3"
            className="zeno-hdr-cloud"
          />
        </svg>
      )}

      {type === "rain" && (
        <svg viewBox="0 0 24 24" className="w-6 h-6" fill="none">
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
            className="zeno-hdr-rain-1"
          />
          <line
            x1="12.5"
            y1="17.5"
            x2="11.5"
            y2="21"
            stroke="#0284C7"
            strokeWidth="1.8"
            strokeLinecap="round"
            className="zeno-hdr-rain-2"
          />
          <line
            x1="16.5"
            y1="17.5"
            x2="15.5"
            y2="21"
            stroke="#0284C7"
            strokeWidth="1.8"
            strokeLinecap="round"
            className="zeno-hdr-rain-3"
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
          from { transform: rotate(0deg); }
          to { transform: rotate(360deg); }
        }
        .zeno-hdr-sun {
          transform-box: fill-box;
          transform-origin: center;
          animation: zenoHdrSun 10s linear infinite;
        }
        @keyframes zenoHdrMoon {
          0%, 100% { transform: rotate(-6deg); }
          50% { transform: rotate(6deg); }
        }
        .zeno-hdr-moon {
          transform-box: fill-box;
          transform-origin: center;
          animation: zenoHdrMoon 4s ease-in-out infinite;
        }
        @keyframes zenoHdrStar {
          0%, 100% { opacity: 0.35; transform: scale(0.85); }
          50% { opacity: 1; transform: scale(1.15); }
        }
        .zeno-hdr-star-1 {
          transform-box: fill-box;
          transform-origin: center;
          animation: zenoHdrStar 2s ease-in-out infinite;
        }
        .zeno-hdr-star-2 {
          transform-box: fill-box;
          transform-origin: center;
          animation: zenoHdrStar 2s ease-in-out 0.9s infinite;
        }
        @keyframes zenoHdrCloud {
          0%, 100% { transform: translateX(-1px); }
          50% { transform: translateX(1.5px); }
        }
        .zeno-hdr-cloud {
          transform-box: fill-box;
          transform-origin: center;
          animation: zenoHdrCloud 3.6s ease-in-out infinite;
        }
        @keyframes zenoHdrRain {
          0% { transform: translateY(-2px); opacity: 0.2; }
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
        @media (prefers-reduced-motion: reduce) {
          .zeno-hdr-sun,
          .zeno-hdr-moon,
          .zeno-hdr-star-1,
          .zeno-hdr-star-2,
          .zeno-hdr-cloud,
          .zeno-hdr-rain-1,
          .zeno-hdr-rain-2,
          .zeno-hdr-rain-3 {
            animation: none;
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
              className={`inline-flex items-center gap-1.5 text-sm font-bold text-ink truncate transition-all duration-500 ease-out ${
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

      <div className="flex items-center gap-2 shrink-0">
        <button
          onClick={onOpenSearch}
          className="flex items-center gap-2 text-sm text-muted bg-transparent border border-line rounded-md px-2.5 sm:px-3 py-1.5 hover:border-moss hover:text-ink transition-colors"
        >
          <Search size={14} />
          <span className="hidden lg:inline">Search everything…</span>
          <kbd className="hidden lg:inline text-[10px] bg-paper border border-line rounded px-1.5 py-0.5 ml-1">
            ⌘K
          </kbd>
        </button>

        <button
          onClick={() => onNavigate("sales", null, { openForm: true })}
          className="flex items-center gap-1.5 bg-ink text-paper text-sm px-3 py-1.5 rounded-md hover:bg-moss-dark transition-colors"
        >
          <Plus size={14} /> <span className="hidden sm:inline">New sale</span>
        </button>
      </div>
    </div>
  );
}


