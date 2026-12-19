"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";
import {
  applySectionToDocument,
  DEFAULT_SECTION,
  loadStoredSection,
  saveStoredSection,
  type SectionId,
} from "@/lib/sections";

interface SectionContextValue {
  section: SectionId;
  setSection: (next: SectionId, persist?: boolean) => void;
}

const SectionContext = createContext<SectionContextValue>({
  section: DEFAULT_SECTION,
  setSection: () => {},
});

export function SectionProvider({ children }: { children: React.ReactNode }) {
  const [section, setSectionState] = useState<SectionId>(DEFAULT_SECTION);

  useEffect(() => {
    const initial = loadStoredSection();
    setSectionState(initial);
    applySectionToDocument(initial);
  }, []);

  const setSection = useCallback((next: SectionId, persist = true) => {
    setSectionState(next);
    applySectionToDocument(next);
    if (persist) {
      saveStoredSection(next);
    }
  }, []);

  return (
    <SectionContext.Provider value={{ section, setSection }}>
      {children}
    </SectionContext.Provider>
  );
}

export function useSection() {
  return useContext(SectionContext);
}
