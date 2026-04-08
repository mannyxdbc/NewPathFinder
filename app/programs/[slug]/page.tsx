import { createClient } from '@/lib/supabase/server'
import Link from 'next/link'
import Navigation from '@/components/Navigation'
import SaveProgramButton from '@/components/SaveProgramButton'
import { notFound } from 'next/navigation'
import { getFreshnessStatus } from '@/lib/utils/freshness'

interface ProgramDetailPageProps {
  params: Promise<{
    slug: string
  }>
}

export default async function ProgramDetailPage({ params }: ProgramDetailPageProps) {
  const supabase = await createClient()
  const { slug } = await params

  // Fetch program with all related data
  const { data: program, error } = await supabase
    .from('programs')
    .select(`
      *,
      schools (
        id,
        name,
        city,
        state_province,
        country,
        website
      ),
      program_levels (
        name,
        description
      ),
      tuition (
        total_tuition,
        semester_1_tuition,
        semester_2_tuition,
        fees_per_semester,
        currency,
        academic_year,
        source_url,
        per_semester_note
      ),
      admission_requirements (
        gpa_minimum,
        gpa_average,
        gmat_gre_required,
        gmat_average,
        gre_average,
        work_exp_years_min,
        work_exp_years_avg,
        lor_count,
        lor_notes,
        sop_required,
        sop_word_limit,
        english_test_required,
        english_test_types,
        english_min_score,
        other_requirements
      ),
      program_advisors (
        name,
        title,
        email,
        phone,
        role_type,
        office_hours
      )
    `)
    .eq('slug', slug)
    .eq('is_published', true)
    .single()

  if (error || !program) {
    notFound()
  }

  // Handle tuition data (could be array or single object)
  const tuitionData = Array.isArray(program.tuition) ? program.tuition[0] : program.tuition
  const admissionReqs = Array.isArray(program.admission_requirements)
    ? program.admission_requirements[0]
    : program.admission_requirements
  const advisors = Array.isArray(program.program_advisors)
    ? program.program_advisors
    : program.program_advisors ? [program.program_advisors] : []

  // Data-tier disclosure flags
  const tuitionUnpublished = !!program.tuition_unpublished
  const tuitionIsEstimate = typeof tuitionData?.source_url === 'string' && tuitionData.source_url.startsWith('statscan-tlac:')
  const reqsIsEstimate = typeof admissionReqs?.other_requirements === 'string' && admissionReqs.other_requirements.startsWith('[Estimate')
  const reqsOtherClean = reqsIsEstimate
    ? admissionReqs.other_requirements.replace(/^\[Estimate[^\]]*\]\s*/, '')
    : admissionReqs?.other_requirements

  // URL is "useful" only if it points somewhere deeper than a school homepage.
  // Bare-domain URLs dump users on the school's front page with no program
  // context, so we hide the "Apply Now" / "View Full Requirements" CTAs.
  const admissionsUrl: string | null = program.admissions_url || null
  const isBareDomain = admissionsUrl
    ? /^https?:\/\/[^/]+\/?$/i.test(admissionsUrl.trim())
    : true
  const hasUsefulUrl = !!admissionsUrl && !isBareDomain

  return (
    <>
      <Navigation />
      <main id="main-content">
        <div className="profile-wrap">
          <Link href="/programs" className="back-btn" aria-label="Back to Programs">
            ← Back to Programs
          </Link>

          {(() => {
            const freshness = getFreshnessStatus(program.last_verified_at)
            return (
              <div className="verified-banner">
                <span className="verified-icon" aria-hidden="true">✓</span>
                <span className="verified-text">Verified Program</span>
                <span className="freshness-pill" style={{background: freshness.bg, color: freshness.color, border: `1px solid ${freshness.border}`}}>
                  <span className="dot" style={{background: freshness.dot}} />
                  {freshness.label}
                </span>
              </div>
            )
          })()}

          <div className="profile-hdr">
            <div className="profile-logo">
              {program.schools.name.substring(0, 2).toUpperCase()}
            </div>
            <div className="profile-meta">
              <div className="profile-school-name">{program.schools.name}</div>
              <h1 className="profile-prog-name">{program.name}</h1>
              <div className="profile-pills">
                <span className="ppill">{program.degree_type}</span>
                <span className="ppill">{program.program_levels.name}</span>
                <span className="ppill accent">
                  {program.schools.city}, {program.schools.state_province}
                </span>
                {program.duration_months && (
                  <span className="ppill">{program.duration_months} months</span>
                )}
                {tuitionData?.currency && (
                  <span className="ppill">{tuitionData.currency}</span>
                )}
              </div>
            </div>
            <div className="profile-actions">
              {tuitionData?.total_tuition && (
                <div className="act-btn act-outline" aria-label={`Total tuition: ${tuitionData.total_tuition.toLocaleString()} ${tuitionData.currency || 'CAD'}`}>
                  ${tuitionData.total_tuition.toLocaleString()}
                </div>
              )}
              <SaveProgramButton programId={program.id} />
              <Link href={`/compare?programs=${program.id}`} className="act-btn act-teal" aria-label="Compare this program">
                Compare
              </Link>
            </div>
          </div>

          {program.description && (
            <div className="description-box">
              <p className="description-text">{program.description}</p>
            </div>
          )}

          <div className="highlights-box">
            <h2 className="data-section-title">Program Highlights</h2>
            <div className="highlight-item">
              <span className="highlight-icon" aria-hidden="true">📚</span>
              <span className="highlight-text">
                <strong>Duration:</strong> {program.duration_months ? `${program.duration_months} months` : 'N/A'}
                {program.duration_semesters && ` (${program.duration_semesters} semesters)`}
              </span>
            </div>
            {program.format && (
              <div className="highlight-item">
                <span className="highlight-icon" aria-hidden="true">💻</span>
                <span className="highlight-text">
                  <strong>Format:</strong> {program.format}
                </span>
              </div>
            )}
            {program.credit_hours && (
              <div className="highlight-item">
                <span className="highlight-icon" aria-hidden="true">🎓</span>
                <span className="highlight-text">
                  <strong>Credit Hours:</strong> {program.credit_hours}
                </span>
              </div>
            )}
            {tuitionUnpublished ? (
              <div className="highlight-item">
                <span className="highlight-icon" aria-hidden="true">💰</span>
                <span className="highlight-text">
                  <strong>Tuition:</strong> Not published — contact school
                </span>
              </div>
            ) : tuitionData?.total_tuition && (
              <div className="highlight-item">
                <span className="highlight-icon" aria-hidden="true">💰</span>
                <span className="highlight-text">
                  <strong>{tuitionIsEstimate ? 'Estimated Tuition:' : 'Total Tuition:'}</strong> ${tuitionData.total_tuition.toLocaleString()} {tuitionData.currency || 'CAD'}
                  {tuitionIsEstimate && (
                    <span className="data-badge data-badge-estimate" title="Provincial average from Statistics Canada TLAC — verify with school">
                      Estimate
                    </span>
                  )}
                </span>
              </div>
            )}
          </div>

          <div className="section-grid">
            <div className="data-section">
              <h2 className="data-section-title">Program Basics</h2>
              <div className="data-row">
                <span className="dk">Duration</span>
                <span className="dv">
                  {program.duration_months ? `${program.duration_months} months` : 'N/A'}
                </span>
              </div>
              <div className="data-row">
                <span className="dk">Semesters</span>
                <span className="dv">{program.duration_semesters || 'N/A'}</span>
              </div>
              <div className="data-row">
                <span className="dk">Format</span>
                <span className="dv">{program.format || 'N/A'}</span>
              </div>
              <div className="data-row">
                <span className="dk">Credit Hours</span>
                <span className="dv">{program.credit_hours || 'N/A'}</span>
              </div>
            </div>

            {tuitionUnpublished ? (
              <div className="data-section">
                <h2 className="data-section-title">Tuition & Fees</h2>
                <p className="data-disclosure">
                  Tuition for this program is not published. This is common for apprenticeships,
                  continuing education, and micro-credential programs where fees vary by cohort.
                  Contact the school directly for current pricing.
                </p>
              </div>
            ) : tuitionData && (
              <div className="data-section">
                <h2 className="data-section-title">
                  Tuition & Fees
                  {tuitionIsEstimate && (
                    <span className="data-badge data-badge-estimate">Estimate</span>
                  )}
                </h2>
                {tuitionIsEstimate && (
                  <p className="data-disclosure">
                    Provincial average from Statistics Canada TLAC (2024/2025). Actual tuition at
                    this school may differ significantly — verify with the school before applying.
                  </p>
                )}
                {tuitionData.total_tuition && (
                  <div className="data-row">
                    <span className="dk">Total Cost</span>
                    <span className="dv accent">
                      ${tuitionData.total_tuition.toLocaleString()} {tuitionData.currency || 'CAD'}
                    </span>
                  </div>
                )}
                {tuitionData.semester_1_tuition && (
                  <div className="data-row">
                    <span className="dk">Semester 1</span>
                    <span className="dv">${tuitionData.semester_1_tuition.toLocaleString()}</span>
                  </div>
                )}
                {tuitionData.semester_2_tuition && (
                  <div className="data-row">
                    <span className="dk">Semester 2</span>
                    <span className="dv">${tuitionData.semester_2_tuition.toLocaleString()}</span>
                  </div>
                )}
                {tuitionData.fees_per_semester && (
                  <div className="data-row">
                    <span className="dk">Fees/Semester</span>
                    <span className="dv">${tuitionData.fees_per_semester.toLocaleString()}</span>
                  </div>
                )}
                {tuitionData.academic_year && (
                  <div className="data-row">
                    <span className="dk">Academic Year</span>
                    <span className="dv">{tuitionData.academic_year}</span>
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="section-grid">
            {admissionReqs && (admissionReqs.gpa_minimum || admissionReqs.gpa_average || admissionReqs.gmat_average || admissionReqs.gre_average || admissionReqs.work_exp_years_avg || admissionReqs.work_exp_years_min || admissionReqs.gmat_gre_required) && (
              <div className="data-section">
                <h2 className="data-section-title">Admission Stats</h2>
                {admissionReqs.gpa_minimum && (
                  <div className="data-row">
                    <span className="dk">Minimum GPA</span>
                    <span className="dv">{admissionReqs.gpa_minimum}</span>
                  </div>
                )}
                {admissionReqs.gpa_average && (
                  <div className="data-row">
                    <span className="dk">Average GPA</span>
                    <span className="dv">{admissionReqs.gpa_average}</span>
                  </div>
                )}
                {admissionReqs.gmat_gre_required && (
                  <div className="data-row">
                    <span className="dk">GMAT/GRE</span>
                    <span className="dv" style={{textTransform: 'capitalize'}}>{admissionReqs.gmat_gre_required.replace('_', ' ')}</span>
                  </div>
                )}
                {admissionReqs.gmat_average && (
                  <div className="data-row">
                    <span className="dk">Average GMAT</span>
                    <span className="dv">{admissionReqs.gmat_average}</span>
                  </div>
                )}
                {admissionReqs.gre_average && (
                  <div className="data-row">
                    <span className="dk">Average GRE</span>
                    <span className="dv">{admissionReqs.gre_average}</span>
                  </div>
                )}
                {admissionReqs.work_exp_years_min != null && (
                  <div className="data-row">
                    <span className="dk">Min Work Experience</span>
                    <span className="dv">{admissionReqs.work_exp_years_min} year{admissionReqs.work_exp_years_min !== 1 ? 's' : ''}</span>
                  </div>
                )}
                {admissionReqs.work_exp_years_avg && (
                  <div className="data-row">
                    <span className="dk">Avg Work Experience</span>
                    <span className="dv">{admissionReqs.work_exp_years_avg} years</span>
                  </div>
                )}
              </div>
            )}

            {(admissionReqs && (admissionReqs.english_test_required || admissionReqs.english_min_score || admissionReqs.lor_count || admissionReqs.sop_required || admissionReqs.other_requirements)) || hasUsefulUrl ? (
              <div className="data-section">
                <h2 className="data-section-title">
                  Application Requirements
                  {reqsIsEstimate && (
                    <span className="data-badge data-badge-estimate">Estimate</span>
                  )}
                </h2>
                {reqsIsEstimate && (
                  <p className="data-disclosure">
                    Typical entry requirements for this program type. Individual schools may have
                    different or additional requirements — verify with the school before applying.
                  </p>
                )}
                {admissionReqs?.english_test_required && (
                  <div className="data-row">
                    <span className="dk">English Test</span>
                    <span className="dv">{admissionReqs.english_test_types || 'TOEFL/IELTS'}</span>
                  </div>
                )}
                {admissionReqs?.english_min_score && (
                  <div className="data-row">
                    <span className="dk">Min Score</span>
                    <span className="dv">{admissionReqs.english_min_score}</span>
                  </div>
                )}
                {admissionReqs?.lor_count && (
                  <div className="data-row">
                    <span className="dk">Letters of Rec</span>
                    <span className="dv">{admissionReqs.lor_count}</span>
                  </div>
                )}
                {admissionReqs?.sop_required && (
                  <div className="data-row">
                    <span className="dk">Statement of Purpose</span>
                    <span className="dv">
                      Required{admissionReqs.sop_word_limit && ` (${admissionReqs.sop_word_limit} words)`}
                    </span>
                  </div>
                )}
                {reqsOtherClean && (
                  <div className="data-row">
                    <span className="dk">Other</span>
                    <span className="dv">{reqsOtherClean}</span>
                  </div>
                )}
                {hasUsefulUrl && (
                  <div style={{marginTop: '0.75rem'}}>
                    <a
                      href={admissionsUrl!}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="advisor-link"
                      style={{fontSize: '0.875rem'}}
                    >
                      View Full Requirements →
                    </a>
                  </div>
                )}
              </div>
            ) : null}
          </div>

          {(advisors.length > 0 || hasUsefulUrl) && (
            <>
              <h2 className="data-section-title" style={{marginTop: '2rem'}}>Admissions Contact</h2>
              {advisors.length > 0 ? advisors.map((advisor: any, idx: number) => {
                const hasRealContact = advisor.email || advisor.phone
                return (
                  <div key={idx} className="advisor-card">
                    <div className="advisor-left">
                      <div className="advisor-name">{advisor.name}</div>
                      <div className="advisor-role">
                        {advisor.title || advisor.role_type || 'Program Advisor'}
                      </div>
                      {hasRealContact ? (
                        <div className="advisor-contact">
                          {advisor.email && (
                            <a
                              href={`mailto:${advisor.email}`}
                              className="advisor-email-prominent"
                              aria-label={`Email ${advisor.name}`}
                              style={{
                                fontFamily: 'var(--font-mono)',
                                fontSize: '0.9375rem',
                                fontWeight: 600,
                                color: 'var(--teal)',
                                textDecoration: 'underline',
                                textUnderlineOffset: '3px',
                              }}
                            >
                              {advisor.email}
                            </a>
                          )}
                          {advisor.phone && <div className="advisor-phone">{advisor.phone}</div>}
                          {advisor.office_hours && (
                            <div style={{
                              fontFamily: 'var(--font)',
                              fontSize: '0.75rem',
                              color: 'var(--ink-4)',
                              marginTop: '4px',
                            }}>
                              Office hours: {advisor.office_hours}
                            </div>
                          )}
                        </div>
                      ) : (
                        <div className="advisor-contact">
                          {hasUsefulUrl ? (
                            <a
                              href={admissionsUrl!}
                              target="_blank"
                              rel="noopener noreferrer"
                              style={{
                                fontFamily: 'var(--font)',
                                fontSize: '0.8125rem',
                                color: 'var(--accent)',
                              }}
                            >
                              Visit admissions page to find contact info →
                            </a>
                          ) : (
                            <div className="advisor-phone">No contact details available</div>
                          )}
                        </div>
                      )}
                    </div>
                    <div style={{display: 'flex', flexDirection: 'column', gap: '0.5rem', alignItems: 'flex-end'}}>
                      {advisor.email && (
                        <a
                          href={`mailto:${advisor.email}`}
                          className="advisor-link"
                          aria-label={`Email ${advisor.name}`}
                          style={{
                            background: 'var(--teal)',
                            color: '#fff',
                            padding: '0.4rem 1rem',
                            borderRadius: '6px',
                            fontWeight: 600,
                            fontSize: '0.8rem',
                            textDecoration: 'none',
                          }}
                        >
                          Email Advisor
                        </a>
                      )}
                      {hasUsefulUrl && (
                        <a
                          href={admissionsUrl!}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="advisor-link"
                          aria-label="Apply to this program"
                        >
                          Apply Now →
                        </a>
                      )}
                    </div>
                  </div>
                )
              }) : hasUsefulUrl && (
                <div className="advisor-card">
                  <div className="advisor-left">
                    <div className="advisor-name">{program.schools.name} Admissions</div>
                    <div className="advisor-role">Admissions Office</div>
                  </div>
                  <a
                    href={admissionsUrl!}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="advisor-link"
                    aria-label="Apply to this program"
                  >
                    Apply Now →
                  </a>
                </div>
              )}
            </>
          )}

          {program.schools.website && (
            <div className="advisor-card">
              <div className="advisor-left">
                <div className="advisor-name">School Information</div>
                <div className="advisor-role">{program.schools.name}</div>
                <div className="advisor-contact">
                  <div className="advisor-phone">
                    {program.schools.city}, {program.schools.state_province}
                    {' • '}
                    Canada
                  </div>
                </div>
              </div>
              <a
                href={program.schools.website}
                target="_blank"
                rel="noopener noreferrer"
                className="advisor-link"
                aria-label={`Visit ${program.schools.name} website`}
              >
                Visit Website →
              </a>
            </div>
          )}

          <div className="data-section" style={{marginTop: '2rem'}}>
            <h2 className="data-section-title">Tags</h2>
            <div style={{display: 'flex', flexWrap: 'wrap', gap: '0.5rem', marginTop: '0.75rem'}}>
              {program.degree_type && <span className="ptag">{program.degree_type}</span>}
              {program.program_levels?.name && <span className="ptag">{program.program_levels.name}</span>}
              {program.format && <span className="ptag">{program.format}</span>}
              <span className="ptag">Canada</span>
              {program.schools.state_province && (
                <span className="ptag">{program.schools.state_province}</span>
              )}
            </div>
          </div>
        </div>
      </main>
    </>
  )
}
