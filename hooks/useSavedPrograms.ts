'use client'

import { useState, useEffect, useCallback } from 'react'

const SAVED_PROGRAMS_KEY = 'scholarpath_saved_programs'
const SAVED_COMPARISONS_KEY = 'scholarpath_saved_comparisons'

export interface SavedComparison {
  id: string
  programIds: string[]
  name: string
  savedAt: string
}

/**
 * Hook for managing saved (bookmarked) programs in localStorage.
 * Returns the list of saved program IDs and functions to add/remove/check them.
 */
export function useSavedPrograms() {
  const [savedIds, setSavedIds] = useState<string[]>([])
  const [isHydrated, setIsHydrated] = useState(false)

  // Read from localStorage on mount
  useEffect(() => {
    try {
      const stored = localStorage.getItem(SAVED_PROGRAMS_KEY)
      if (stored) {
        const parsed = JSON.parse(stored)
        if (Array.isArray(parsed)) {
          setSavedIds(parsed)
        }
      }
    } catch {
      // localStorage unavailable or corrupt — start fresh
    }
    setIsHydrated(true)
  }, [])

  // Persist to localStorage whenever savedIds changes (skip initial empty state)
  useEffect(() => {
    if (!isHydrated) return
    try {
      localStorage.setItem(SAVED_PROGRAMS_KEY, JSON.stringify(savedIds))
    } catch {
      // Storage full or unavailable — fail silently
    }
  }, [savedIds, isHydrated])

  const toggleSaved = useCallback((programId: string) => {
    setSavedIds(prev => {
      if (prev.includes(programId)) {
        return prev.filter(id => id !== programId)
      }
      return [...prev, programId]
    })
  }, [])

  const isSaved = useCallback(
    (programId: string) => savedIds.includes(programId),
    [savedIds]
  )

  const addMultiple = useCallback((programIds: string[]) => {
    setSavedIds(prev => {
      const newIds = programIds.filter(id => !prev.includes(id))
      return newIds.length > 0 ? [...prev, ...newIds] : prev
    })
  }, [])

  const clearAll = useCallback(() => {
    setSavedIds([])
  }, [])

  return { savedIds, toggleSaved, addMultiple, isSaved, clearAll, isHydrated }
}

/**
 * Hook for managing saved comparisons in localStorage.
 * A saved comparison is a snapshot of which program IDs were being compared,
 * with a user-provided or auto-generated name.
 */
export function useSavedComparisons() {
  const [comparisons, setComparisons] = useState<SavedComparison[]>([])
  const [isHydrated, setIsHydrated] = useState(false)

  useEffect(() => {
    try {
      const stored = localStorage.getItem(SAVED_COMPARISONS_KEY)
      if (stored) {
        const parsed = JSON.parse(stored)
        if (Array.isArray(parsed)) {
          setComparisons(parsed)
        }
      }
    } catch {
      // localStorage unavailable or corrupt
    }
    setIsHydrated(true)
  }, [])

  useEffect(() => {
    if (!isHydrated) return
    try {
      localStorage.setItem(SAVED_COMPARISONS_KEY, JSON.stringify(comparisons))
    } catch {
      // Storage full or unavailable
    }
  }, [comparisons, isHydrated])

  const saveComparison = useCallback((programIds: string[], name?: string) => {
    const newComparison: SavedComparison = {
      id: crypto.randomUUID(),
      programIds,
      name: name || `Comparison ${new Date().toLocaleDateString()}`,
      savedAt: new Date().toISOString(),
    }
    setComparisons(prev => [...prev, newComparison])
    return newComparison
  }, [])

  const removeComparison = useCallback((comparisonId: string) => {
    setComparisons(prev => prev.filter(c => c.id !== comparisonId))
  }, [])

  const clearAll = useCallback(() => {
    setComparisons([])
  }, [])

  return { comparisons, saveComparison, removeComparison, clearAll, isHydrated }
}
