export type FreshnessStatus = {
  label: 'Fresh' | 'Aging' | 'Stale' | 'Unverified'
  color: string
  bg: string
  border: string
  dot: string
}

/**
 * Derives a data freshness status from a last_verified_at timestamp.
 * Thresholds: <90 days = Fresh, 90–180 days = Aging, >180 days = Stale, null = Unverified
 */
export function getFreshnessStatus(lastVerifiedAt: string | null | undefined): FreshnessStatus {
  if (!lastVerifiedAt) {
    return { label: 'Unverified', color: '#6b7280', bg: '#6b728015', border: '#6b728030', dot: '#6b7280' }
  }

  const ageDays = (Date.now() - new Date(lastVerifiedAt).getTime()) / (1000 * 60 * 60 * 24)

  if (ageDays < 90) {
    return { label: 'Fresh',      color: '#166534', bg: '#16653415', border: '#16653430', dot: '#166534' }
  } else if (ageDays < 180) {
    return { label: 'Aging',      color: '#92400e', bg: '#92400e15', border: '#92400e30', dot: '#d97706' }
  } else {
    return { label: 'Stale',      color: '#dc2626', bg: '#dc262615', border: '#dc262630', dot: '#dc2626' }
  }
}
