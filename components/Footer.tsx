import Link from 'next/link'

export default function Footer() {
  return (
    <footer className="site-footer">
      <div className="footer-inner">
        {/* Brand */}
        <div>
          <div className="footer-brand-logo">
            <div className="footer-brand-icon">S</div>
            <span className="footer-brand-name">ScholarPath</span>
          </div>
          <p className="footer-brand-desc">
            Graduate program research made simple. Compare programs side by side with verified tuition, admissions data, and advisor contacts.
          </p>
          <p className="footer-brand-sub">US + Canada · MVP</p>
        </div>

        {/* Quick Links */}
        <div>
          <div className="footer-col-title">Navigate</div>
          <ul className="footer-links">
            <li><Link href="/">Home</Link></li>
            <li><Link href="/programs">Browse Programs</Link></li>
            <li><Link href="/compare">Compare</Link></li>
            <li><Link href="/about">About</Link></li>
          </ul>
        </div>

        {/* Resources */}
        <div>
          <div className="footer-col-title">Resources</div>
          <ul className="footer-links">
            <li>
              <a href="https://github.com/Mannnny/NewPathFinder" target="_blank" rel="noopener noreferrer">
                GitHub
              </a>
            </li>
            <li><a href="#">Documentation</a></li>
            <li><a href="#">Support</a></li>
          </ul>
        </div>
      </div>

      <div className="footer-bottom">
        <span className="footer-copy">© {new Date().getFullYear()} ScholarPath. All rights reserved.</span>
        <div className="footer-legal">
          <a href="#">Privacy Policy</a>
          <a href="#">Terms of Service</a>
          <a href="#">Contact</a>
        </div>
      </div>
    </footer>
  )
}
