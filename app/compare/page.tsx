'use client'

import { Suspense, useEffect, useState } from 'react'
import { useSearchParams, useRouter } from 'next/navigation'
import Link from 'next/link'
import Navigation from '@/components/Navigation'
import { createClient } from '@/lib/supabase/client'
import { getFreshnessStatus } from '@/lib/utils/freshness'
import { useSavedPrograms, useSavedComparisons } from '@/hooks/useSavedPrograms'

function CompareContent() {
  const searchParams = useSearchParams()
  const router = useRouter()
  const programIds = searchParams.get('programs')?.split(',').filter(Boolean) || []
  const [programs, setPrograms] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [fetchError, setFetchError] = useState<string | null>(null)
  const [saveConfirm, setSaveConfirm] = useState(false)
  const [saveAllConfirm, setSaveAllConfirm] = useState(false)

  const { savedIds, toggleSaved, addMultiple, isSaved, isHydrated: savedHydrated } = useSavedPrograms()
  const { comparisons, saveComparison, removeComparison, isHydrated: compHydrated } = useSavedComparisons()

  useEffect(() => {
    async function fetchPrograms() {
      if (programIds.length === 0) {
        setLoading(false)
        return
      }

      const supabase = createClient()
      const { data, error } = await supabase
        .from('programs')
        .select(`
          *,
          schools (name, city, state_province, country, website),
          program_levels (name),
          tuition (total_tuition, semester_1_tuition, semester_2_tuition, currency),
          admission_requirements (*)
        `)
        .in('id', programIds)

      if (error) {
        setFetchError('Failed to load programs. Please try again.')
      } else if (data) {
        setPrograms(data)
      }
      setLoading(false)
    }

    fetchPrograms()
  }, [programIds.join(',')])

  const removeProgram = (programId: string) => {
    const updated = programs.filter(p => p.id !== programId)
    setPrograms(updated)
    if (updated.length === 0) {
      router.replace('/compare')
    } else {
      router.replace(`/compare?programs=${updated.map(p => p.id).join(',')}`)
    }
  }

  const handleSaveComparison = () => {
    if (programs.length < 2) return
    const name = programs.map(p => p.schools?.name || 'Unknown').join(' vs ')
    saveComparison(programs.map(p => p.id), name)
    setSaveConfirm(true)
    setTimeout(() => setSaveConfirm(false), 2500)
  }

  const handleSaveAllPrograms = () => {
    addMultiple(programs.map(p => p.id))
    setSaveAllConfirm(true)
    setTimeout(() => setSaveAllConfirm(false), 2500)
  }

  // Check if current comparison already exists in saved list
  const currentProgramIdSet = programs.map(p => p.id).sort().join(',')
  const isComparisonAlreadySaved = comparisons.some(
    c => [...c.programIds].sort().join(',') === currentProgramIdSet
  )

  if (loading) {
    return (
      <>
        <Navigation />
        <main id="main-content">
          <div className="empty">
            <div className="empty-icon">⏳</div>
            <div className="empty-t">Loading programs...</div>
          </div>
        </main>
      </>
    )
  }

  if (fetchError) {
    return (
      <>
        <Navigation />
        <main id="main-content">
          <div className="compare-wrap">
            <Link href="/programs" className="back-btn">← Back to Programs</Link>
            <div className="empty">
              <div className="empty-icon">⚠️</div>
              <div className="empty-t">Something went wrong</div>
              <div className="empty-s">{fetchError}</div>
              <Link href="/programs" className="btn-primary" style={{marginTop: '1.5rem', display: 'inline-block'}}>
                Browse Programs
              </Link>
            </div>
          </div>
        </main>
      </>
    )
  }

  // ── Empty state: no programs selected ──
  if (programs.length === 0) {
    return (
      <>
        <Navigation />
        <main id="main-content">
          <div className="compare-wrap">
            <Link href="/programs" className="back-btn">
              ← Back to Programs
            </Link>
            <div className="compare-intro">
              <h2>Compare Programs</h2>
              <p>Select programs from the browse page to compare them side-by-side</p>
            </div>

            <div className="empty">
              <div className="empty-icon">📊</div>
              <div className="empty-t">No programs selected</div>
              <div className="empty-s">
                Browse our catalog and add programs to your comparison tray
              </div>
              <Link
                href="/programs"
                className="btn-primary"
                style={{marginTop: '1.5rem', display: 'inline-flex'}}
              >
                Add Programs
              </Link>
            </div>

            {/* Saved comparisons section */}
            {compHydrated && comparisons.length > 0 && (
              <div className="saved-section">
                <h3 className="saved-section-title">Saved Comparisons</h3>
                <ul className="saved-list" role="list">
                  {comparisons.map(comp => (
                    <li key={comp.id} className="saved-item">
                      <Link
                        href={`/compare?programs=${comp.programIds.join(',')}`}
                        className="saved-item-link"
                      >
                        <span className="saved-item-name">{comp.name}</span>
                        <span className="saved-item-meta">
                          {comp.programIds.length} programs · saved {new Date(comp.savedAt).toLocaleDateString()}
                        </span>
                      </Link>
                      <button
                        className="saved-item-rm"
                        onClick={() => removeComparison(comp.id)}
                        aria-label={`Remove saved comparison: ${comp.name}`}
                      >
                        Remove
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* Saved programs section */}
            {savedHydrated && savedIds.length > 0 && (
              <div className="saved-section">
                <h3 className="saved-section-title">
                  Saved Programs
                  <span className="saved-count">{savedIds.length}</span>
                </h3>
                <p style={{fontSize: '0.8rem', color: 'var(--ink-4)', marginBottom: '0.75rem'}}>
                  You can compare your saved programs by selecting them on the browse page.
                </p>
                <Link href="/programs" className="btn-secondary" style={{display: 'inline-flex'}}>
                  View Saved Programs
                </Link>
              </div>
            )}
          </div>
        </main>
      </>
    )
  }

  // ── Active comparison: programs loaded ──
  return (
    <>
      <Navigation />
      <main id="main-content">
        <div className="compare-wrap">
      <Link href="/programs" className="back-btn" aria-label="Back to Programs">
        ← Back to Programs
      </Link>

      <div className="compare-intro">
        <div className="compare-intro-row">
          <div>
            <h2>Compare Programs</h2>
            <p>Comparing {programs.length} program{programs.length > 1 ? 's' : ''} side-by-side</p>
          </div>
          <div className="compare-actions">
            <Link href="/programs" className="btn-secondary compare-add-btn">
              + Add More
            </Link>
            {programs.length >= 2 && (
              <button
                className={`btn-primary compare-save-btn ${saveConfirm ? 'saved' : ''} ${isComparisonAlreadySaved ? 'already-saved' : ''}`}
                onClick={handleSaveComparison}
                disabled={isComparisonAlreadySaved}
                aria-label={isComparisonAlreadySaved ? 'Comparison already saved' : 'Save this comparison'}
              >
                {saveConfirm ? 'Saved' : isComparisonAlreadySaved ? 'Saved' : 'Save Comparison'}
              </button>
            )}
            <button
              className={`btn-secondary compare-save-all-btn ${saveAllConfirm ? 'save-confirmed' : ''}`}
              onClick={handleSaveAllPrograms}
              aria-label="Save all programs in this comparison"
            >
              {saveAllConfirm ? 'All Saved' : 'Save All Programs'}
            </button>
          </div>
        </div>
      </div>

      <div className="cmp-scroll">
        <table className="cmp-table">
          <caption className="sr-only">Program comparison — {programs.length} program{programs.length > 1 ? 's' : ''} side by side</caption>
          <thead>
            <tr>
              <th scope="col">Criteria</th>
              {programs.map((program) => (
                <th key={program.id} scope="col">
                  <div className="cth-school">{program.schools?.name || 'Unknown'}</div>
                  <Link
                    href={`/programs/${program.slug}`}
                    className="cth-name"
                    aria-label={`View ${program.name} details`}
                  >
                    {program.name}
                  </Link>
                  <div className="cth-actions">
                    <button
                      className={`cmp-save ${isSaved(program.id) ? 'is-saved' : ''}`}
                      onClick={() => toggleSaved(program.id)}
                      aria-label={isSaved(program.id) ? `Unsave ${program.name}` : `Save ${program.name}`}
                      aria-pressed={isSaved(program.id)}
                    >
                      {isSaved(program.id) ? 'Saved' : 'Save'}
                    </button>
                    <button
                      className="cmp-rm"
                      aria-label={`Remove ${program.name} from comparison`}
                      onClick={() => removeProgram(program.id)}
                    >
                      Remove
                    </button>
                  </div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            <tr className="cmp-section-row">
              <td colSpan={programs.length + 1}>BASICS</td>
            </tr>

            <tr>
              <td>Degree Type</td>
              {programs.map((program) => (
                <td key={program.id}>
                  <span className="cmp-val">{program.degree_type || 'N/A'}</span>
                </td>
              ))}
            </tr>

            <tr>
              <td>Program Level</td>
              {programs.map((program) => (
                <td key={program.id}>
                  <span className="cmp-val">{program.program_levels?.name || 'N/A'}</span>
                </td>
              ))}
            </tr>

            <tr>
              <td>Location</td>
              {programs.map((program) => (
                <td key={program.id}>
                  <span className="cmp-val">
                    {program.schools?.city || 'N/A'}, {program.schools?.state_province || ''}
                  </span>
                </td>
              ))}
            </tr>

            <tr>
              <td>Duration</td>
              {programs.map((program) => (
                <td key={program.id}>
                  <span className="cmp-val">
                    {program.duration_months ? `${program.duration_months} months` : 'N/A'}
                  </span>
                </td>
              ))}
            </tr>

            <tr>
              <td>Format</td>
              {programs.map((program) => (
                <td key={program.id}>
                  <span className="cmp-val">{program.format || 'N/A'}</span>
                </td>
              ))}
            </tr>

            <tr>
              <td>Credit Hours</td>
              {programs.map((program) => (
                <td key={program.id}>
                  <span className="cmp-val">{program.credit_hours || 'N/A'}</span>
                </td>
              ))}
            </tr>

            <tr className="cmp-section-row">
              <td colSpan={programs.length + 1}>TUITION</td>
            </tr>

            <tr>
              <td>Total Tuition</td>
              {programs.map((program) => {
                const tuition = Array.isArray(program.tuition) ? program.tuition[0] : program.tuition
                const allTuitions = programs
                  .map(p => (Array.isArray(p.tuition) ? p.tuition[0] : p.tuition)?.total_tuition)
                  .filter(Boolean)
                const minTuition = allTuitions.length > 0 ? Math.min(...allTuitions) : null
                const isBest = tuition?.total_tuition === minTuition && minTuition !== null

                return (
                  <td key={program.id}>
                    {tuition?.total_tuition ? (
                      <span className={`cmp-val ${isBest ? 'best' : ''}`}>
                        ${tuition.total_tuition.toLocaleString()} {tuition.currency || 'CAD'}
                      </span>
                    ) : (
                      <span className="cmp-val">N/A</span>
                    )}
                  </td>
                )
              })}
            </tr>

            <tr>
              <td>Currency</td>
              {programs.map((program) => {
                const tuition = Array.isArray(program.tuition) ? program.tuition[0] : program.tuition
                return (
                  <td key={program.id}>
                    <span className="cmp-val">{tuition?.currency || 'CAD'}</span>
                  </td>
                )
              })}
            </tr>

            <tr className="cmp-section-row">
              <td colSpan={programs.length + 1}>ADMISSIONS</td>
            </tr>

            <tr>
              <td>Average GPA</td>
              {programs.map((program) => {
                const reqs = Array.isArray(program.admission_requirements)
                  ? program.admission_requirements[0]
                  : program.admission_requirements
                const allGPAs = programs
                  .map(p => {
                    const r = Array.isArray(p.admission_requirements) ? p.admission_requirements[0] : p.admission_requirements
                    return r?.gpa_average
                  })
                  .filter(Boolean)
                const maxGPA = allGPAs.length > 0 ? Math.max(...allGPAs) : null
                const isBest = reqs?.gpa_average === maxGPA && maxGPA !== null

                return (
                  <td key={program.id}>
                    <span className={`cmp-val ${isBest ? 'best' : ''}`}>
                      {reqs?.gpa_average || 'N/A'}
                    </span>
                  </td>
                )
              })}
            </tr>

            <tr>
              <td>Minimum GPA</td>
              {programs.map((program) => {
                const reqs = Array.isArray(program.admission_requirements)
                  ? program.admission_requirements[0]
                  : program.admission_requirements
                return (
                  <td key={program.id}>
                    <span className="cmp-val">{reqs?.gpa_minimum || 'N/A'}</span>
                  </td>
                )
              })}
            </tr>

            <tr>
              <td>Average GMAT</td>
              {programs.map((program) => {
                const reqs = Array.isArray(program.admission_requirements)
                  ? program.admission_requirements[0]
                  : program.admission_requirements
                return (
                  <td key={program.id}>
                    <span className="cmp-val">{reqs?.gmat_average || 'N/A'}</span>
                  </td>
                )
              })}
            </tr>

            <tr>
              <td>Average GRE</td>
              {programs.map((program) => {
                const reqs = Array.isArray(program.admission_requirements)
                  ? program.admission_requirements[0]
                  : program.admission_requirements
                return (
                  <td key={program.id}>
                    <span className="cmp-val">{reqs?.gre_average || 'N/A'}</span>
                  </td>
                )
              })}
            </tr>

            <tr>
              <td>Work Experience (Avg)</td>
              {programs.map((program) => {
                const reqs = Array.isArray(program.admission_requirements)
                  ? program.admission_requirements[0]
                  : program.admission_requirements
                return (
                  <td key={program.id}>
                    <span className="cmp-val">
                      {reqs?.work_exp_years_avg ? `${reqs.work_exp_years_avg} years` : 'N/A'}
                    </span>
                  </td>
                )
              })}
            </tr>

            <tr className="cmp-section-row">
              <td colSpan={programs.length + 1}>APPLICATION</td>
            </tr>

            <tr>
              <td>GMAT/GRE Required</td>
              {programs.map((program) => {
                const reqs = Array.isArray(program.admission_requirements)
                  ? program.admission_requirements[0]
                  : program.admission_requirements
                return (
                  <td key={program.id}>
                    {reqs?.gmat_gre_required ? (
                      <span className="cmp-badge amber">Required</span>
                    ) : (
                      <span className="cmp-val">Not Required</span>
                    )}
                  </td>
                )
              })}
            </tr>

            <tr>
              <td>Letters of Rec</td>
              {programs.map((program) => {
                const reqs = Array.isArray(program.admission_requirements)
                  ? program.admission_requirements[0]
                  : program.admission_requirements
                return (
                  <td key={program.id}>
                    <span className="cmp-val">{reqs?.lor_count || 'N/A'}</span>
                  </td>
                )
              })}
            </tr>

            <tr>
              <td>Work Experience (Min)</td>
              {programs.map((program) => {
                const reqs = Array.isArray(program.admission_requirements)
                  ? program.admission_requirements[0]
                  : program.admission_requirements
                return (
                  <td key={program.id}>
                    <span className="cmp-val">
                      {reqs?.work_exp_years_min ? `${reqs.work_exp_years_min} years` : 'N/A'}
                    </span>
                  </td>
                )
              })}
            </tr>

            <tr className="cmp-section-row">
              <td colSpan={programs.length + 1}>DATA</td>
            </tr>

            <tr>
              <td>Freshness</td>
              {programs.map((program) => {
                const f = getFreshnessStatus(program.last_verified_at)
                return (
                  <td key={program.id}>
                    <span className="freshness-pill" style={{background: f.bg, color: f.color, border: `1px solid ${f.border}`}}>
                      <span className="dot" style={{background: f.dot}} />
                      {f.label}
                    </span>
                  </td>
                )
              })}
            </tr>

            <tr>
              <td>School Website</td>
              {programs.map((program) => (
                <td key={program.id}>
                  {program.schools?.website ? (
                    <a
                      href={program.schools?.website}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="cmp-val"
                      style={{color: 'var(--accent)'}}
                      aria-label={`Visit ${program.schools?.name || 'Unknown'} website`}
                    >
                      Visit →
                    </a>
                  ) : (
                    <span className="cmp-val">N/A</span>
                  )}
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>

      <div className="compare-footer">
        <Link href="/programs" className="btn-primary">
          + Add More Programs
        </Link>
        {programs.length >= 2 && !isComparisonAlreadySaved && (
          <button
            className={`btn-secondary ${saveConfirm ? 'save-confirmed' : ''}`}
            onClick={handleSaveComparison}
            aria-label="Save this comparison"
          >
            {saveConfirm ? 'Comparison Saved' : 'Save This Comparison'}
          </button>
        )}
      </div>

      {/* Saved comparisons section */}
      {compHydrated && comparisons.length > 0 && (
        <div className="saved-section">
          <h3 className="saved-section-title">Saved Comparisons</h3>
          <ul className="saved-list" role="list">
            {comparisons.map(comp => {
              const isCurrentComparison = [...comp.programIds].sort().join(',') === currentProgramIdSet
              return (
                <li key={comp.id} className={`saved-item ${isCurrentComparison ? 'current' : ''}`}>
                  <Link
                    href={`/compare?programs=${comp.programIds.join(',')}`}
                    className="saved-item-link"
                    aria-current={isCurrentComparison ? 'true' : undefined}
                  >
                    <span className="saved-item-name">{comp.name}</span>
                    <span className="saved-item-meta">
                      {comp.programIds.length} programs · saved {new Date(comp.savedAt).toLocaleDateString()}
                    </span>
                  </Link>
                  <button
                    className="saved-item-rm"
                    onClick={() => removeComparison(comp.id)}
                    aria-label={`Remove saved comparison: ${comp.name}`}
                  >
                    Remove
                  </button>
                </li>
              )
            })}
          </ul>
        </div>
      )}
        </div>
      </main>
    </>
  )
}

export default function ComparePage() {
  return (
    <Suspense fallback={
      <>
        <Navigation />
        <main id="main-content">
          <div className="empty">
            <div className="empty-icon">⏳</div>
            <div className="empty-t">Loading comparison...</div>
          </div>
        </main>
      </>
    }>
      <CompareContent />
    </Suspense>
  )
}
