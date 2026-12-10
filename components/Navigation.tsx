"use client";

import { createContext, useContext } from "react";

/** Which screen is open (the run list, a new repair's intake, or one repair)
    and how to open another; the menu bar's tabs navigate with it. */
export interface Navigation {
  open: string | "new" | null;
  openRun: (runId: string | "new" | null) => void;
}

export const NavigationContext = createContext<Navigation>({ open: null, openRun: () => {} });

export const useNavigation = () => useContext(NavigationContext);
