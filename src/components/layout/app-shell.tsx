"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  BarChart3,
  Bell,
  CalendarDays,
  CarFront,
  ClipboardList,
  FileSpreadsheet,
  FolderOpen,
  LayoutDashboard,
  LogOut,
  Menu,
  PhoneCall,
  Search,
  Settings,
  ShoppingCart,
  TrendingUp,
  Users,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { ROLE_LABELS } from "@/lib/constants";
import { formatDateTimeFR, formatMAD, getInitials } from "@/lib/domain/formatters";
import { logoutAction } from "@/actions/auth";
import { markNotificationReadAction } from "@/actions/settings";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import type { Notification, UserContext } from "@/types/database";

const NAV_ITEMS = [
  { href: "/dashboard", label: "Tableau de bord", icon: LayoutDashboard },
  { href: "/clients", label: "Clients", icon: Users },
  { href: "/prospects", label: "Prospects & Pipeline", icon: TrendingUp },
  { href: "/vehicules", label: "Catalogue véhicules", icon: CarFront },
  { href: "/rendez-vous", label: "Rendez-vous & Essais", icon: CalendarDays },
  { href: "/devis", label: "Devis & Offres", icon: FileSpreadsheet },
  { href: "/commandes", label: "Commandes & Ventes", icon: ShoppingCart },
  { href: "/relances", label: "Relances clients", icon: PhoneCall },
  { href: "/documents", label: "Documents", icon: FolderOpen },
  { href: "/rapports", label: "Rapports & Perf.", icon: BarChart3 },
  { href: "/parametres", label: "Paramètres", icon: Settings },
];

interface SearchResult {
  customers: { id: string; full_name: string; phone: string; city: string }[];
  vehicles: { id: string; brand: string; model: string; version: string; selling_price: number }[];
  orders: { id: string; reference: string; status: string; agreed_price: number }[];
}

export function AppShell({
  context,
  overdueCount,
  notifications,
  children,
}: {
  context: UserContext | null;
  overdueCount: number;
  notifications: Notification[];
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResult | null>(null);
  const [searching, setSearching] = useState(false);
  const [searchFocused, setSearchFocused] = useState(false);

  const unreadCount = notifications.filter((n) => !n.is_read).length;

  useEffect(() => {
    if (!context || query.trim().length < 2) {
      setResults(null);
      return;
    }
    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const res = await fetch(`/api/search?q=${encodeURIComponent(query.trim())}`);
        if (res.ok) {
          setResults(await res.json());
        }
      } finally {
        setSearching(false);
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [query, context]);

  const SidebarContent = (
    <div className="flex h-full flex-col bg-[#0b192c] text-slate-200">
      {/* Brand */}
      <div className="flex h-16 items-center gap-3 border-b border-white/10 px-5">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#1d4ed8] shadow-md shadow-blue-950/50">
          <CarFront className="h-5 w-5 text-white" />
        </div>
        <div className="min-w-0">
          <p className="truncate text-sm font-bold tracking-wide text-white">AUTO HALL</p>
          <p className="truncate text-[10px] font-medium uppercase tracking-[0.18em] text-blue-300">
            CRM Commercial
          </p>
        </div>
        <button
          onClick={() => setMobileOpen(false)}
          className="ml-auto rounded-md p-1 text-slate-400 hover:bg-white/10 hover:text-white lg:hidden cursor-pointer"
          aria-label="Fermer le menu"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Navigation */}
      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-0.5">
        {NAV_ITEMS.map((item) => {
          const active =
            pathname === item.href ||
            (item.href !== "/dashboard" && pathname.startsWith(item.href));
          const isFollowUp = item.href === "/relances";
          return (
            <Link
              key={item.href}
              href={item.href}
              prefetch={false}
              onClick={() => setMobileOpen(false)}
              className={cn(
                "group flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors",
                active
                  ? "bg-[#1d4ed8] text-white shadow-sm"
                  : "text-slate-300 hover:bg-white/8 hover:text-white"
              )}
            >
              <item.icon
                className={cn(
                  "h-4 w-4 shrink-0 transition-colors",
                  active ? "text-white" : "text-slate-400 group-hover:text-blue-300"
                )}
              />
              <span className="truncate">{item.label}</span>
              {isFollowUp && overdueCount > 0 && (
                <span className="ml-auto inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-rose-500 px-1.5 text-[10px] font-semibold text-white">
                  {overdueCount}
                </span>
              )}
            </Link>
          );
        })}
      </nav>

      {/* Concession active */}
      <div className="border-t border-white/10 p-4">
        <div className="rounded-lg bg-white/5 p-3">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-blue-300">
            Concession
          </p>
          <p className="mt-1 truncate text-xs font-medium text-white">
            {context?.dealership.name ?? "Non connectée"}
          </p>
          <p className="truncate text-[11px] text-slate-400">
            {context?.dealership.city ?? "Configuration requise"} · MAD
          </p>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-[#f4f6f9]">
      {/* Sidebar Desktop */}
      <aside className="hidden lg:fixed lg:inset-y-0 lg:left-0 lg:z-30 lg:block lg:w-64">
        {SidebarContent}
      </aside>

      {/* Drawer Mobile */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div
            className="fixed inset-0 bg-[#0b192c]/60 backdrop-blur-[2px]"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="fixed inset-y-0 left-0 w-72 max-w-[85vw] shadow-2xl">
            {SidebarContent}
          </aside>
        </div>
      )}

      {/* Zone principale */}
      <div className="flex min-w-0 flex-1 flex-col lg:pl-64">
        {/* Topbar */}
        <header className="sticky top-0 z-20 flex h-16 items-center gap-3 border-b border-slate-200 bg-white/95 px-4 backdrop-blur supports-[backdrop-filter]:bg-white/80 sm:px-6">
          <button
            onClick={() => setMobileOpen(true)}
            className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden cursor-pointer"
            aria-label="Ouvrir le menu"
          >
            <Menu className="h-5 w-5" />
          </button>

          {/* Recherche globale */}
          <div className="relative flex-1 max-w-md">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onFocus={() => setSearchFocused(true)}
              onBlur={() => setTimeout(() => setSearchFocused(false), 180)}
              placeholder="Rechercher client, tél., CIN, véhicule, commande..."
              className="pl-9 bg-slate-50 border-slate-200 focus:bg-white"
            />
            {searchFocused && query.trim().length >= 2 && (
              <div className="absolute left-0 right-0 top-11 z-40 rounded-xl border border-slate-200 bg-white p-2 shadow-xl max-h-96 overflow-y-auto">
                {searching && (
                  <p className="px-3 py-2 text-xs text-slate-500">Recherche en cours...</p>
                )}
                {!searching &&
                  results &&
                  results.customers.length === 0 &&
                  results.vehicles.length === 0 &&
                  results.orders.length === 0 && (
                    <p className="px-3 py-3 text-xs text-slate-500">
                      Aucun résultat pour « {query} ».
                    </p>
                  )}
                {results && results.customers.length > 0 && (
                  <div className="mb-2">
                    <p className="px-2 py-1 text-[10px] font-semibold uppercase text-slate-400">
                      Clients
                    </p>
                    {results.customers.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onMouseDown={() => router.push(`/clients/${c.id}`)}
                        className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-xs hover:bg-blue-50 cursor-pointer"
                      >
                        <span className="font-medium text-[#0b192c]">{c.full_name}</span>
                        <span className="text-slate-500">{c.phone}</span>
                      </button>
                    ))}
                  </div>
                )}
                {results && results.vehicles.length > 0 && (
                  <div className="mb-2">
                    <p className="px-2 py-1 text-[10px] font-semibold uppercase text-slate-400">
                      Véhicules
                    </p>
                    {results.vehicles.map((v) => (
                      <button
                        key={v.id}
                        type="button"
                        onMouseDown={() => router.push(`/vehicules`)}
                        className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-xs hover:bg-blue-50 cursor-pointer"
                      >
                        <span className="font-medium text-[#0b192c]">
                          {v.brand} {v.model} ({v.version})
                        </span>
                        <span className="text-slate-500 tabular-nums">
                          {formatMAD(v.selling_price)}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
                {results && results.orders.length > 0 && (
                  <div>
                    <p className="px-2 py-1 text-[10px] font-semibold uppercase text-slate-400">
                      Commandes
                    </p>
                    {results.orders.map((o) => (
                      <button
                        key={o.id}
                        type="button"
                        onMouseDown={() => router.push(`/commandes`)}
                        className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-xs hover:bg-blue-50 cursor-pointer"
                      >
                        <span className="font-medium text-[#0b192c]">{o.reference}</span>
                        <span className="text-slate-500 tabular-nums">
                          {formatMAD(o.agreed_price)}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="ml-auto flex items-center gap-2">
            {/* Notifications */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon" className="relative" aria-label="Notifications">
                  <Bell className="h-4 w-4 text-slate-600" />
                  {unreadCount > 0 && (
                    <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-rose-500" />
                  )}
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-80">
                <DropdownMenuLabel className="flex items-center justify-between">
                  <span>Notifications</span>
                  {unreadCount > 0 && (
                    <Badge variant="destructive">{unreadCount} non lue(s)</Badge>
                  )}
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                {notifications.length === 0 ? (
                  <p className="px-3 py-6 text-center text-xs text-slate-500">
                    Aucune notification récente.
                  </p>
                ) : (
                  <div className="max-h-72 overflow-y-auto">
                    {notifications.slice(0, 8).map((n) => (
                      <DropdownMenuItem
                        key={n.id}
                        className="flex flex-col items-start gap-0.5 py-2.5"
                        onClick={async () => {
                          if (!n.is_read) await markNotificationReadAction(n.id);
                          if (n.href) router.push(n.href);
                        }}
                      >
                        <span
                          className={cn(
                            "text-xs font-medium",
                            n.is_read ? "text-slate-600" : "text-[#0b192c]"
                          )}
                        >
                          {n.title}
                        </span>
                        {n.body && (
                          <span className="text-[11px] text-slate-500 line-clamp-2">
                            {n.body}
                          </span>
                        )}
                        <span className="text-[10px] text-slate-400">
                          {formatDateTimeFR(n.created_at)}
                        </span>
                      </DropdownMenuItem>
                    ))}
                  </div>
                )}
              </DropdownMenuContent>
            </DropdownMenu>

            {/* Profil utilisateur */}
            {context ? (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button className="flex items-center gap-2.5 rounded-lg p-1.5 pr-2.5 transition-colors hover:bg-slate-100 cursor-pointer">
                    <Avatar className="h-8 w-8">
                      <AvatarFallback>{getInitials(context.profile.full_name)}</AvatarFallback>
                    </Avatar>
                    <div className="hidden text-left sm:block">
                      <p className="text-xs font-semibold leading-tight text-[#0b192c]">
                        {context.profile.full_name}
                      </p>
                      <p className="text-[10px] text-slate-500">
                        {ROLE_LABELS[context.role]}
                      </p>
                    </div>
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-56">
                  <DropdownMenuLabel>
                    <p className="text-xs font-semibold text-[#0b192c]">
                      {context.profile.full_name}
                    </p>
                    <p className="text-[11px] font-normal text-slate-500 truncate">
                      {context.profile.email}
                    </p>
                  </DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem asChild>
                    <Link href="/parametres">
                      <Settings className="h-4 w-4" />
                      Paramètres
                    </Link>
                  </DropdownMenuItem>
                  <DropdownMenuItem asChild>
                    <Link href="/rapports">
                      <ClipboardList className="h-4 w-4" />
                      Mes rapports
                    </Link>
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    className="text-rose-600 focus:bg-rose-50 focus:text-rose-700"
                    onClick={async () => {
                      await logoutAction();
                    }}
                  >
                    <LogOut className="h-4 w-4" />
                    Déconnexion
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            ) : (
              <Button asChild size="sm" variant="navy">
                <Link href="/login">Connexion</Link>
              </Button>
            )}
          </div>
        </header>

        {/* Contenu */}
        <main className="flex-1 p-4 sm:p-6 lg:p-7 max-w-[1600px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
