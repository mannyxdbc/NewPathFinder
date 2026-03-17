import type { Metadata } from 'next'
import Footer from '@/components/Footer'
import './globals.css'

export const metadata: Metadata = {
  title: 'ScholarPath - Graduate Program Research Made Simple',
  description: 'Compare MBA and graduate programs side by side. Structured data, verified contacts, and honest freshness indicators.',
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="en">
      <body>
        <a href="#main-content" className="skip-link">Skip to main content</a>
        {children}
        <Footer />
      </body>
    </html>
  )
}
