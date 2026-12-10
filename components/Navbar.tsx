"use client";

import { useAccount } from "./Account";
import { useNavigation } from "./Navigation";
import { ChevronDownIcon } from "./icons";
import { buttonClass, cn } from "./ui";
import { authUrl } from "@/lib/auth";

function AccountMenu() {
  const { user, onLogout } = useAccount();
  if (!user) {
    return (
      <a href={authUrl()} className={buttonClass("secondary")}>
        Log in
      </a>
    );
  }
  return (
    <div className="group relative">
      <button
        type="button"
        aria-haspopup="menu"
        aria-label={`Account: ${user.displayName}`}
        className="flex h-9 cursor-pointer items-center gap-2 rounded-full border border-border bg-surface pr-3 pl-1 text-sm text-muted transition-colors hover:border-border-strong hover:text-foreground"
      >
        <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-accent text-xs font-semibold text-accent-contrast uppercase">
          {user.displayName.slice(0, 1)}
        </span>
        <span className="hidden max-w-32 truncate font-medium sm:block">{user.displayName}</span>
        <ChevronDownIcon size={14} />
      </button>
      {/* the padding bridges the gap, so the menu stays open on the way down */}
      <div className="invisible absolute top-full right-0 z-50 translate-y-1 pt-2 opacity-0 transition-all duration-150 ease-out group-focus-within:visible group-focus-within:translate-y-0 group-focus-within:opacity-100 group-hover:visible group-hover:translate-y-0 group-hover:opacity-100">
        <div className="w-60 rounded-2xl border border-border bg-surface p-2 shadow-xl">
          <div className="px-3 py-2">
            <p className="truncate text-sm font-medium">{user.displayName}</p>
            {user.email && <p className="truncate text-xs text-muted">{user.email}</p>}
          </div>
          <button
            type="button"
            onClick={onLogout}
            className="w-full cursor-pointer rounded-xl px-3 py-2 text-left text-sm text-muted transition-colors hover:bg-surface-2 hover:text-foreground"
          >
            Log out
          </button>
        </div>
      </div>
    </div>
  );
}

const tabClass = (active: boolean) =>
  cn(
    "rounded-full px-3 py-1.5 text-sm transition-colors",
    active ? "bg-surface-2 font-medium text-foreground" : "cursor-pointer text-muted hover:text-foreground",
  );

/*
  The menu bar: the app's favicon and name, the tabs, and the account pill.
  "All Repairs" opens the run list and "New Repair" a new repair's intake;
  each is marked current while its screen is open. Inside a repair neither is.
*/
export default function Navbar() {
  const { open, openRun } = useNavigation();
  const tab = (label: string, target: "new" | null, title: string) =>
    open === target ? (
      <span aria-current="page" className={tabClass(true)}>
        {label}
      </span>
    ) : (
      <button type="button" title={title} className={tabClass(false)} onClick={() => openRun(target)}>
        {label}
      </button>
    );
  const brand = (
    <>
      {/* the app's own favicon (app/icon.svg) */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/icon.svg" alt="" width={28} height={28} className="h-7 w-7" />
      <span className="max-[480px]:hidden">Write to Repair</span>
    </>
  );
  return (
    <header className="shrink-0 border-b border-border/60 bg-background/80 backdrop-blur-md">
      <div className="mx-auto flex h-14 max-w-6xl items-center gap-6 px-4 sm:px-6">
        {open === null ? (
          <span className="flex shrink-0 items-center gap-2 font-semibold tracking-tight">{brand}</span>
        ) : (
          <button
            type="button"
            onClick={() => openRun(null)}
            className="flex shrink-0 cursor-pointer items-center gap-2 font-semibold tracking-tight"
          >
            {brand}
          </button>
        )}
        <nav className="flex items-center gap-1">
          {tab("All Repairs", null, "Show all repairs")}
          {tab("New Repair", "new", "Start a new repair")}
        </nav>
        <div className="ml-auto">
          <AccountMenu />
        </div>
      </div>
    </header>
  );
}
