import Link from 'next/link'
import Navigation from '@/components/Navigation'
import { createClient } from '@/lib/supabase/server'

export default async function Home() {
  const supabase = await createClient()

  const [{ count: programCount }, { count: schoolCount }] = await Promise.all([
    supabase.from('programs').select('*', { count: 'exact', head: true }).eq('is_published', true),
    supabase.from('schools').select('*', { count: 'exact', head: true }),
  ])

  const programs = programCount ?? 0
  const schools = schoolCount ?? 0

  return (
    <>
      <Navigation />

      <main id="main-content">
        {/* Hero Section */}
        <div className="hero-wrap">
          <div className="hero-bg" aria-hidden="true" />
          <div className="hero-content">
            <div className="hero-tag">
              CA & US
            </div>
            <h1 className="hero-h1">
              Research university programs<br />
              without the <em>noise.</em>
            </h1>
            <p className="hero-sub">
              ScholarPath centralises tuition, admissions data, deadlines, and advisor contacts for graduate programs across the US and Canada — so you can compare programs in minutes, not hours.
            </p>
            <div className="hero-stats">
              <div className="hero-stat">
                <div className="hero-stat-n">{programs.toLocaleString()}+</div>
                <div className="hero-stat-l">Programs</div>
              </div>
              <div className="hero-stat">
                <div className="hero-stat-n">{schools}+</div>
                <div className="hero-stat-l">Universities</div>
              </div>
            </div>
            <div className="hero-actions">
              <Link href="/programs" className="btn-primary">
                Browse Programs →
              </Link>
            </div>
          </div>
        </div>
      </main>
    </>
  )
}
