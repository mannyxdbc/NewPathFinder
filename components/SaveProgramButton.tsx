'use client'

import { useSavedPrograms } from '@/hooks/useSavedPrograms'

interface SaveProgramButtonProps {
  programId: string
  className?: string
}

export default function SaveProgramButton({ programId, className = '' }: SaveProgramButtonProps) {
  const { isSaved, toggleSaved, isHydrated } = useSavedPrograms()

  const saved = isSaved(programId)

  return (
    <button
      className={`act-btn ${saved ? 'act-primary saved' : 'act-primary'} ${className}`}
      onClick={() => toggleSaved(programId)}
      aria-label={saved ? 'Unsave program' : 'Save program'}
      aria-pressed={saved}
      disabled={!isHydrated}
    >
      {saved ? 'Saved' : 'Save'}
    </button>
  )
}
