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
    return { label: 'Unverified', color: '#4b5563', bg: '#4b556315', border: '#4b556330', dot: '#4b5563' }
  }

  const ageDays = (Date.now() - new Date(lastVerifiedAt).getTime()) / (1000 * 60 * 60 * 24)

  if (ageDays < 90) {
    return { label: 'Fresh',      color: '#166534', bg: '#16653415', border: '#16653430', dot: '#166534' }
  } else if (ageDays < 180) {
    return { label: 'Aging',      color: '#92400e', bg: '#92400e15', border: '#92400e30', dot: '#d97706' }
  } else {
    return { label: 'Stale',      color: '#b91c1c', bg: '#b91c1c15', border: '#b91c1c30', dot: '#b91c1c' }
  }
}
