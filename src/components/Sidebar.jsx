import {
  Home,
  BadgePlusIcon,
  Wallet,
  UploadCloud,
  PackageCheck,
  Settings,
  Building2,
  LogOut,
  X,
  MoreHorizontal,
  Warehouse,
} from "lucide-react";
import { useEffect, useState } from "react";
import { DEFAULT_BUSINESS_PROFILE, getBusinessProfile } from "../utils/billing";

const PRIMARY_MOBILE_KEYS = ["dashboard", "sales", "packaging", "inventory"];

const STANDARD_NAV_ITEMS = [
  { key: "dashboard", label: "Dashboard", icon: Home },
  { key: "sales", label: "Sales orders", icon: BadgePlusIcon },
  { key: "packaging", label: "Packaging", icon: PackageCheck },
  { key: "inventory", label: "Inventory", icon: Warehouse },
  { key: "contacts", label: "Contacts", icon: Building2 },
  { key: "import", label: "Import data", icon: UploadCloud },
];

function triggerHaptic(pattern = 25) {
  try {
    if (
      typeof navigator !== "undefined" &&
      typeof navigator.vibrate === "function"
    ) {
      navigator.vibrate(pattern);
    }
  } catch {
    // Ignore unsupported browsers (such as Firefox) or blocked calls
  }
}

export default function Sidebar({
  active,
  onNavigate,
  open,
  onClose,
  isAdmin,
  username,
  onLogout,
}) {
  const [profile, setProfile] = useState(DEFAULT_BUSINESS_PROFILE);
  const [moreOpen, setMoreOpen] = useState(false);

  useEffect(() => {
    setProfile(getBusinessProfile());
  }, []);

  const items = isAdmin
    ? [
        { key: "dashboard", label: "Dashboard", icon: Home },
        { key: "sales", label: "Sales orders", icon: BadgePlusIcon },
        { key: "packaging", label: "Packaging", icon: PackageCheck },
        { key: "expenses", label: "Expenses", icon: Wallet },
        { key: "inventory", label: "Inventory", icon: Warehouse },
        { key: "contacts", label: "Contacts", icon: Building2 },
        { key: "import", label: "Import data", icon: UploadCloud },
        { key: "users", label: "Settings", icon: Settings },
      ]
    : STANDARD_NAV_ITEMS;

  const mobilePrimaryItems = PRIMARY_MOBILE_KEYS.map((key) =>
    items.find((item) => item.key === key),
  ).filter(Boolean);

  const mobileMoreItems = items.filter(
    (item) => !PRIMARY_MOBILE_KEYS.includes(item.key),
  );

  const isMoreActive = mobileMoreItems.some((item) => item.key === active);

  const handleSelectRoute = (key) => {
    onNavigate(key);
    setMoreOpen(false);
    onClose?.();
  };

  return (
    <>
      {/* DESKTOP SIDEBAR (md+) */}
      <aside
        className={`hidden md:flex w-60 shrink-0 border-r material-sidebar flex-col fixed inset-y-0 left-0 z-40 transition-transform duration-[420ms] ease-spring md:sticky md:top-0 md:h-screen md:translate-x-0 overflow-y-auto ${
          open ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="px-6 py-7 flex items-center justify-between">
          <div>
            <p className="font-display text-2xl tracking-tight text-ink">Zeno</p>
            <p className="text-xs text-muted mt-0.5 tracking-wide uppercase">
              Ledger
            </p>
          </div>
        </div>

        <nav className="flex-1 px-3">
          {items.map(({ key, label, icon: Icon }) => {
            const isActive = active === key;
            return (
              <button
                key={key}
                type="button"
                onPointerDown={() => triggerHaptic(25)}
                onClick={() => handleSelectRoute(key)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-md text-sm mb-1 transition-colors ${
                  isActive
                    ? "bg-moss-light text-moss-dark font-medium"
                    : "text-muted hover:bg-paper hover:text-ink"
                }`}
              >
                <Icon size={16} strokeWidth={1.75} />
                {label}
              </button>
            );
          })}
        </nav>

        <div className="px-6 py-5 border-t border-line space-y-3">
          {username && (
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-sm text-ink truncate">{username}</p>
                <p className="text-xs text-muted capitalize">
                  {isAdmin ? "admin" : "user"}
                </p>
              </div>
              <img
                src={profile.logoUrl || DEFAULT_BUSINESS_PROFILE.logoUrl}
                alt="Business logo"
                className="w-8 h-8 inline-block rounded-md object-cover border border-line"
              />
              <button
                type="button"
                onPointerDown={() => triggerHaptic(25)}
                onClick={onLogout}
                className="text-muted hover:text-clay shrink-0"
                title="Log out"
              >
                <LogOut size={15} />
              </button>
            </div>
          )}

          <p className="text-xs text-muted leading-relaxed">
            Simply Minimal . Simply Modern.
          </p>
        </div>
      </aside>

      {/* MOBILE "MORE" CHEAP GLASSMORPHISM POPOVER */}
      {moreOpen && (
        <div className="md:hidden fixed inset-0 z-50 pointer-events-none">
          <div
            className="fixed inset-0 bg-black/20 pointer-events-auto"
            onClick={() => setMoreOpen(false)}
          />
          <div
            style={{
              background: "rgba(255, 255, 255, 0.72)",
              backdropFilter: "blur(8px)",
              WebkitBackdropFilter: "blur(8px)",
              border: "2px solid rgba(255, 255, 255, 0.9)",
              boxShadow: "0 10px 25px rgba(0, 0, 0, 0.22)",
            }}
            className="pointer-events-auto fixed inset-x-3 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] rounded-2xl p-4 space-y-3 text-ink"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-2 border-b border-white/80">
              <span className="text-xs font-semibold uppercase tracking-wider text-ink/75">
                More options
              </span>
              <button
                type="button"
                onPointerDown={() => triggerHaptic(20)}
                onClick={() => setMoreOpen(false)}
                className="bg-white/60 border border-white/90 text-ink/80 hover:text-ink p-1 rounded-md active:scale-95 transition-transform"
                aria-label="Close more menu"
              >
                <X size={15} strokeWidth={2} />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {mobileMoreItems.map(({ key, label, icon: Icon }) => {
                const isActive = active === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onPointerDown={() => triggerHaptic(25)}
                    onClick={() => handleSelectRoute(key)}
                    style={{
                      background: isActive
                        ? "rgba(255, 255, 255, 0.92)"
                        : "rgba(255, 255, 255, 0.52)",
                      backdropFilter: "blur(6px)",
                      WebkitBackdropFilter: "blur(6px)",
                      borderColor: isActive
                        ? "#ffffff"
                        : "rgba(255, 255, 255, 0.85)",
                      boxShadow: "0 2px 6px rgba(0, 0, 0, 0.08)",
                    }}
                    className={`flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-sm border text-left active:scale-[0.98] transition-all ${
                      isActive
                        ? "text-ink font-semibold"
                        : "text-ink/80 hover:text-ink"
                    }`}
                  >
                    <Icon
                      size={17}
                      strokeWidth={isActive ? 2 : 1.75}
                      className="shrink-0 text-current"
                    />
                    <span className="truncate">{label}</span>
                  </button>
                );
              })}
            </div>

            {username && (
              <div className="pt-3 border-t border-white/80 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <img
                    src={profile.logoUrl || DEFAULT_BUSINESS_PROFILE.logoUrl}
                    alt="Business logo"
                    className="w-7 h-7 rounded-md object-cover border border-white shrink-0"
                  />
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-ink truncate">
                      {username}
                    </p>
                    <p className="text-[11px] text-ink/65 capitalize">
                      {isAdmin ? "admin" : "user"}
                    </p>
                  </div>
                </div>

                {onLogout && (
                  <button
                    type="button"
                    onPointerDown={() => triggerHaptic(25)}
                    onClick={() => {
                      setMoreOpen(false);
                      onLogout();
                    }}
                    style={{
                      background: "rgba(255, 255, 255, 0.65)",
                      backdropFilter: "blur(6px)",
                      WebkitBackdropFilter: "blur(6px)",
                      borderColor: "rgba(255, 255, 255, 0.9)",
                      boxShadow: "0 2px 6px rgba(0, 0, 0, 0.08)",
                    }}
                    className="flex items-center gap-1.5 text-xs font-medium text-clay px-2.5 py-1.5 rounded-lg border shrink-0 active:scale-95 transition-transform"
                  >
                    <LogOut size={13} strokeWidth={1.75} />
                    Log out
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* FIXED MOBILE BOTTOM NAVIGATION BAR */}
      <nav
        aria-label="Mobile bottom navigation"
        style={{
          background: "rgba(255, 255, 255, 0.45)",
          backdropFilter: "blur(24px) saturate(200%)",
          WebkitBackdropFilter: "blur(24px) saturate(200%)",
          border: "1px solid rgba(255, 255, 255, 0.60)",
          boxShadow:
            "0 2px 0 0 rgba(255, 255, 255, 0.80) inset, 0 -1px 0 0 rgba(0, 0, 0, 0.06) inset, 0 8px 32px rgba(0, 0, 0, 0.12)",
        }}
        className="md:hidden fixed inset-x-3 bottom-[calc(0.75rem+env(safe-area-inset-bottom))] z-40 rounded-full px-1.5 py-1"
      >
        <div className="grid grid-cols-5 h-12">
          {mobilePrimaryItems.map(({ key, icon: Icon }) => {
            const isActive = active === key && !moreOpen;
            const shortLabel =
              key === "dashboard"
                ? "Dashboard"
                : key === "sales"
                  ? "Sales"
                  : key === "packaging"
                    ? "Packaging"
                    : "Inventory";

            return (
              <button
                key={key}
                type="button"
                onPointerDown={() => triggerHaptic(25)}
                onClick={() => handleSelectRoute(key)}
                style={
                  isActive
                    ? {
                        background: "rgba(255, 255, 255, 0.65)",
                        boxShadow:
                          "0 1px 0 0 rgba(255, 255, 255, 0.85) inset",
                      }
                    : undefined
                }
                className={`flex flex-col items-center justify-center gap-0.5 rounded-full text-[11px] active:scale-95 transition-all ${
                  isActive
                    ? "text-ink font-semibold"
                    : "text-ink/70 hover:text-ink"
                }`}
              >
                <Icon
                  size={18}
                  strokeWidth={isActive ? 2 : 1.75}
                  className="text-current"
                />
                <span className="truncate">{shortLabel}</span>
              </button>
            );
          })}

          <button
            type="button"
            onPointerDown={() => triggerHaptic(25)}
            onClick={() => setMoreOpen((prev) => !prev)}
            style={
              moreOpen || isMoreActive
                ? {
                    background: "rgba(255, 255, 255, 0.85)",
                    backdropFilter: "blur(6px)",
                    WebkitBackdropFilter: "blur(6px)",
                    border: "1.5px solid #ffffff",
                    boxShadow: "0 2px 8px rgba(0, 0, 0, 0.16)",
                  }
                : undefined
            }
            className={`flex flex-col items-center justify-center gap-0.5 rounded-full text-[11px] active:scale-95 transition-all ${
              moreOpen || isMoreActive
                ? "text-ink font-semibold"
                : "text-ink/70 hover:text-ink"
            }`}
          >
            <MoreHorizontal
              size={18}
              strokeWidth={moreOpen || isMoreActive ? 2 : 1.75}
              className="text-current"
            />
            <span>More</span>
          </button>
        </div>
      </nav>
    </>
  );
}
