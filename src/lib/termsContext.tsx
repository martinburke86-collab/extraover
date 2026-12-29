'use client'
// The project's terminology (see terminology.ts), shared with every page so
// page titles use the same names as the sidebar.
import { createContext, useContext } from 'react'
import { DEFAULT_TERMS, type Terms } from './terminology'

const TermsContext = createContext<Terms>(DEFAULT_TERMS)

export function TermsProvider({ terms, children }: { terms: Terms; children: React.ReactNode }) {
  return <TermsContext.Provider value={terms}>{children}</TermsContext.Provider>
}

export function useTerms(): Terms {
  return useContext(TermsContext)
}
