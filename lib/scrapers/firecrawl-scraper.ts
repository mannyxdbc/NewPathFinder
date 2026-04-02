/**
 * Firecrawl-powered university program scraper.
 *
 * Uses Firecrawl's scrape + map APIs to extract structured program data
 * from Canadian (and US) university grad program pages. Replaces the
 * brittle cheerio-based scrapers with clean markdown extraction.
 */

import Firecrawl from '@mendable/firecrawl-js'

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface ScrapedProgram {
  university: string
  name: string
  degreeType: string
  level: 'undergraduate' | 'graduate' | 'professional'
  url: string
  faculty?: string
  description?: string
  duration?: string
  tuition?: {
    domestic?: number
    international?: number
    currency: string
  }
  admissionRequirements?: {
    gpaMinimum?: string
    greRequired?: boolean
    gmatRequired?: boolean
    toeflMinimum?: number
    ieltsMinimum?: number
    lorCount?: number
    sopRequired?: boolean
    workExperience?: string
    englishTestRequired?: boolean
    otherRequirements?: string[]
  }
}

export interface UniversityConfig {
  name: string
  country: 'CA'
  province?: string
  gradProgramsUrl: string
  /** CSS-style path pattern for individual program pages (used with map --search) */
  programPathPattern?: string
  /** If true, this is a college/polytechnic — use broader program search */
  isCollege?: boolean
}

// ---------------------------------------------------------------------------
// Canadian university configurations
// ---------------------------------------------------------------------------

export const CANADIAN_UNIVERSITIES: UniversityConfig[] = [
  // British Columbia
  {
    name: 'University of British Columbia',
    country: 'CA',
    province: 'BC',
    gradProgramsUrl: 'https://www.grad.ubc.ca/prospective-students/graduate-degree-programs',
  },
  {
    name: 'Simon Fraser University',
    country: 'CA',
    province: 'BC',
    gradProgramsUrl: 'https://www.sfu.ca/gradstudies/apply/programs.html',
  },
  {
    name: 'University of Victoria',
    country: 'CA',
    province: 'BC',
    gradProgramsUrl: 'https://www.uvic.ca/graduate/programs/index.php',
  },
  {
    name: 'University of Northern British Columbia',
    country: 'CA',
    province: 'BC',
    gradProgramsUrl: 'https://www.unbc.ca/graduate-programs',
  },
  {
    name: 'Thompson Rivers University',
    country: 'CA',
    province: 'BC',
    gradProgramsUrl: 'https://www.tru.ca/programs/graduate.html',
  },
  {
    name: 'BCIT',
    country: 'CA',
    province: 'BC',
    gradProgramsUrl: 'https://www.bcit.ca/programs/?program_type=graduate',
  },
  {
    name: 'Capilano University',
    country: 'CA',
    province: 'BC',
    gradProgramsUrl: 'https://www.capilanou.ca/programs--courses/',
  },
  {
    name: 'Kwantlen Polytechnic University',
    country: 'CA',
    province: 'BC',
    gradProgramsUrl: 'https://www.kpu.ca/programs',
  },
  {
    name: 'Royal Roads University',
    country: 'CA',
    province: 'BC',
    gradProgramsUrl: 'https://www.royalroads.ca/programs',
  },

  // Ontario
  {
    name: 'University of Toronto',
    country: 'CA',
    province: 'ON',
    gradProgramsUrl: 'https://www.sgs.utoronto.ca/programs/',
  },
  {
    name: 'University of Waterloo',
    country: 'CA',
    province: 'ON',
    gradProgramsUrl: 'https://uwaterloo.ca/future-graduate-students/programs',
  },
  {
    name: 'Western University',
    country: 'CA',
    province: 'ON',
    gradProgramsUrl: 'https://grad.uwo.ca/programs/index.html',
  },
  {
    name: "Queen's University",
    country: 'CA',
    province: 'ON',
    gradProgramsUrl: 'https://www.queensu.ca/grad-postdoc/grad-studies/programs-degrees',
  },
  {
    name: 'McMaster University',
    country: 'CA',
    province: 'ON',
    gradProgramsUrl: 'https://gs.mcmaster.ca/programs/',
  },
  {
    name: 'University of Ottawa',
    country: 'CA',
    province: 'ON',
    gradProgramsUrl: 'https://www.uottawa.ca/graduate-studies/programs',
  },
  {
    name: 'York University',
    country: 'CA',
    province: 'ON',
    gradProgramsUrl: 'https://www.yorku.ca/gradstudies/graduate-programs/',
  },
  {
    name: 'Carleton University',
    country: 'CA',
    province: 'ON',
    gradProgramsUrl: 'https://graduate.carleton.ca/programs/',
  },
  {
    name: 'Toronto Metropolitan University',
    country: 'CA',
    province: 'ON',
    gradProgramsUrl: 'https://www.torontomu.ca/graduate/programs/',
  },
  {
    name: 'University of Guelph',
    country: 'CA',
    province: 'ON',
    gradProgramsUrl: 'https://graduatestudies.uoguelph.ca/programs',
  },
  {
    name: 'University of Windsor',
    country: 'CA',
    province: 'ON',
    gradProgramsUrl: 'https://www.uwindsor.ca/graduate-studies/programs',
  },
  {
    name: 'Wilfrid Laurier University',
    country: 'CA',
    province: 'ON',
    gradProgramsUrl: 'https://www.wlu.ca/programs/graduate/index.html',
  },
  {
    name: 'Brock University',
    country: 'CA',
    province: 'ON',
    gradProgramsUrl: 'https://brocku.ca/graduate-studies/programs/',
  },
  {
    name: 'Ontario Tech University',
    country: 'CA',
    province: 'ON',
    gradProgramsUrl: 'https://ontariotechu.ca/programs/graduate/',
  },
  {
    name: 'Lakehead University',
    country: 'CA',
    province: 'ON',
    gradProgramsUrl: 'https://www.lakeheadu.ca/programs/graduate',
  },
  {
    name: 'Trent University',
    country: 'CA',
    province: 'ON',
    gradProgramsUrl: 'https://www.trentu.ca/graduatestudies/programs',
  },
  {
    name: 'Nipissing University',
    country: 'CA',
    province: 'ON',
    gradProgramsUrl: 'https://www.nipissingu.ca/academics/graduate-studies',
  },
  {
    name: 'Laurentian University',
    country: 'CA',
    province: 'ON',
    gradProgramsUrl: 'https://laurentian.ca/graduate-studies',
  },

  // Quebec
  {
    name: 'McGill University',
    country: 'CA',
    province: 'QC',
    gradProgramsUrl: 'https://www.mcgill.ca/gradapplicants/programs',
  },
  {
    name: 'Concordia University',
    country: 'CA',
    province: 'QC',
    gradProgramsUrl: 'https://www.concordia.ca/sgs/programs.html',
  },
  {
    name: 'Université Laval',
    country: 'CA',
    province: 'QC',
    gradProgramsUrl: 'https://www.ulaval.ca/etudes/programmes',
  },
  {
    name: 'Université de Montréal',
    country: 'CA',
    province: 'QC',
    gradProgramsUrl: 'https://admission.umontreal.ca/programmes/',
  },
  {
    name: 'Université de Sherbrooke',
    country: 'CA',
    province: 'QC',
    gradProgramsUrl: 'https://www.usherbrooke.ca/admission/programmes',
  },
  {
    name: 'HEC Montréal',
    country: 'CA',
    province: 'QC',
    gradProgramsUrl: 'https://www.hec.ca/en/programs/index.html',
  },

  // Alberta
  {
    name: 'University of Alberta',
    country: 'CA',
    province: 'AB',
    gradProgramsUrl: 'https://www.ualberta.ca/graduate-studies/prospective-students/explore-programs',
  },
  {
    name: 'University of Calgary',
    country: 'CA',
    province: 'AB',
    gradProgramsUrl: 'https://grad.ucalgary.ca/future-students/explore-programs',
  },
  {
    name: 'University of Lethbridge',
    country: 'CA',
    province: 'AB',
    gradProgramsUrl: 'https://www.ulethbridge.ca/graduate-studies/programs',
  },
  {
    name: 'Athabasca University',
    country: 'CA',
    province: 'AB',
    gradProgramsUrl: 'https://www.athabascau.ca/programs/graduate/index.html',
  },

  // Saskatchewan & Manitoba
  {
    name: 'University of Saskatchewan',
    country: 'CA',
    province: 'SK',
    gradProgramsUrl: 'https://grad.usask.ca/programs/index.php',
  },
  {
    name: 'University of Manitoba',
    country: 'CA',
    province: 'MB',
    gradProgramsUrl: 'https://umanitoba.ca/graduate-studies/programs',
  },
  {
    name: 'University of Regina',
    country: 'CA',
    province: 'SK',
    gradProgramsUrl: 'https://www.uregina.ca/gradstudies/programs/index.html',
  },
  {
    name: 'University of Winnipeg',
    country: 'CA',
    province: 'MB',
    gradProgramsUrl: 'https://www.uwinnipeg.ca/graduate-studies/programs.html',
  },
  {
    name: 'Brandon University',
    country: 'CA',
    province: 'MB',
    gradProgramsUrl: 'https://www.brandonu.ca/graduate-studies/programs/',
  },

  // Atlantic
  {
    name: 'Dalhousie University',
    country: 'CA',
    province: 'NS',
    gradProgramsUrl: 'https://www.dal.ca/faculty/gradstudies/programs.html',
  },
  {
    name: 'University of New Brunswick',
    country: 'CA',
    province: 'NB',
    gradProgramsUrl: 'https://www.unb.ca/academics/programs/graduate.html',
  },
  {
    name: 'Memorial University of Newfoundland',
    country: 'CA',
    province: 'NL',
    gradProgramsUrl: 'https://www.mun.ca/sgs/programs/',
  },
  {
    name: 'Saint Mary\'s University',
    country: 'CA',
    province: 'NS',
    gradProgramsUrl: 'https://www.smu.ca/academics/graduate-programs.html',
  },
  {
    name: 'Acadia University',
    country: 'CA',
    province: 'NS',
    gradProgramsUrl: 'https://www2.acadiau.ca/graduate.html',
  },
  {
    name: 'Cape Breton University',
    country: 'CA',
    province: 'NS',
    gradProgramsUrl: 'https://www.cbu.ca/academics/graduate-programs/',
  },
  {
    name: 'Mount Allison University',
    country: 'CA',
    province: 'NB',
    gradProgramsUrl: 'https://www.mta.ca/programs/',
  },
  {
    name: 'St. Thomas University',
    country: 'CA',
    province: 'NB',
    gradProgramsUrl: 'https://www.stu.ca/graduate/',
  },
  {
    name: 'University of Prince Edward Island',
    country: 'CA',
    province: 'PE',
    gradProgramsUrl: 'https://www.upei.ca/programs?field_program_level_target_id=38',
  },
]

// ---------------------------------------------------------------------------
// Canadian college & polytechnic configurations
// ---------------------------------------------------------------------------

export const CANADIAN_COLLEGES: UniversityConfig[] = [
  // ── British Columbia ──────────────────────────────────────────────────────
  { name: 'Camosun College', country: 'CA', province: 'BC', isCollege: true, gradProgramsUrl: 'https://camosun.ca/programs-courses' },
  { name: 'Douglas College', country: 'CA', province: 'BC', isCollege: true, gradProgramsUrl: 'https://www.douglascollege.ca/programs-courses' },
  { name: 'Langara College', country: 'CA', province: 'BC', isCollege: true, gradProgramsUrl: 'https://langara.ca/programs-and-courses/programs/index.html' },
  { name: 'Okanagan College', country: 'CA', province: 'BC', isCollege: true, gradProgramsUrl: 'https://www.okanagan.bc.ca/programs' },
  { name: 'College of New Caledonia', country: 'CA', province: 'BC', isCollege: true, gradProgramsUrl: 'https://cnc.bc.ca/programs' },
  { name: 'Selkirk College', country: 'CA', province: 'BC', isCollege: true, gradProgramsUrl: 'https://selkirk.ca/programs' },
  { name: 'North Island College', country: 'CA', province: 'BC', isCollege: true, gradProgramsUrl: 'https://www.nic.bc.ca/programs/' },
  { name: 'Columbia College', country: 'CA', province: 'BC', isCollege: true, gradProgramsUrl: 'https://www.columbiacollege.ca/programs/' },
  { name: 'College of the Rockies', country: 'CA', province: 'BC', isCollege: true, gradProgramsUrl: 'https://cotr.bc.ca/programs/' },
  { name: 'Coast Mountain College', country: 'CA', province: 'BC', isCollege: true, gradProgramsUrl: 'https://coastmountaincollege.ca/programs' },
  { name: 'Vancouver Community College', country: 'CA', province: 'BC', isCollege: true, gradProgramsUrl: 'https://www.vcc.ca/programs/' },
  { name: 'Justice Institute of British Columbia', country: 'CA', province: 'BC', isCollege: true, gradProgramsUrl: 'https://www.jibc.ca/programs' },
  { name: 'British Columbia Institute of Technology', country: 'CA', province: 'BC', isCollege: true, gradProgramsUrl: 'https://www.bcit.ca/programs/' },

  // ── Alberta ───────────────────────────────────────────────────────────────
  { name: 'SAIT', country: 'CA', province: 'AB', isCollege: true, gradProgramsUrl: 'https://www.sait.ca/programs-and-courses' },
  { name: 'NAIT', country: 'CA', province: 'AB', isCollege: true, gradProgramsUrl: 'https://www.nait.ca/programs' },
  { name: 'Bow Valley College', country: 'CA', province: 'AB', isCollege: true, gradProgramsUrl: 'https://bowvalleycollege.ca/programs' },
  { name: 'NorQuest College', country: 'CA', province: 'AB', isCollege: true, gradProgramsUrl: 'https://www.norquest.ca/programs.aspx' },
  { name: 'Lethbridge College', country: 'CA', province: 'AB', isCollege: true, gradProgramsUrl: 'https://lethbridgecollege.ca/programs' },
  { name: 'Medicine Hat College', country: 'CA', province: 'AB', isCollege: true, gradProgramsUrl: 'https://www.mhc.ab.ca/ProgramsandCourses' },
  { name: 'Olds College of Agriculture & Technology', country: 'CA', province: 'AB', isCollege: true, gradProgramsUrl: 'https://www.oldscollege.ca/programs/index.html' },
  { name: 'Lakeland College', country: 'CA', province: 'AB', isCollege: true, gradProgramsUrl: 'https://www.lakelandcollege.ca/programs/' },
  { name: 'Northwestern Polytechnic', country: 'CA', province: 'AB', isCollege: true, gradProgramsUrl: 'https://www.nwpolytech.ca/programs/' },
  { name: 'Red Deer Polytechnic', country: 'CA', province: 'AB', isCollege: true, gradProgramsUrl: 'https://rdpolytech.ca/programs' },
  { name: 'Keyano College', country: 'CA', province: 'AB', isCollege: true, gradProgramsUrl: 'https://www.keyano.ca/en/programs-and-courses/programs-and-courses.aspx' },

  // ── Saskatchewan ──────────────────────────────────────────────────────────
  { name: 'Saskatchewan Polytechnic', country: 'CA', province: 'SK', isCollege: true, gradProgramsUrl: 'https://saskpolytech.ca/programs-and-courses/' },
  { name: 'Carlton Trail College', country: 'CA', province: 'SK', isCollege: true, gradProgramsUrl: 'https://www.carltontrailcollege.com/programs/' },
  { name: 'Great Plains College', country: 'CA', province: 'SK', isCollege: true, gradProgramsUrl: 'https://www.greatplainscollege.ca/programs' },
  { name: 'Parkland College', country: 'CA', province: 'SK', isCollege: true, gradProgramsUrl: 'https://www.parklandcollege.sk.ca/programs' },

  // ── Manitoba ──────────────────────────────────────────────────────────────
  { name: 'Red River College Polytechnic', country: 'CA', province: 'MB', isCollege: true, gradProgramsUrl: 'https://www.rrc.ca/explore/programs/' },
  { name: 'Assiniboine Community College', country: 'CA', province: 'MB', isCollege: true, gradProgramsUrl: 'https://assiniboine.net/programs' },
  { name: 'University College of the North', country: 'CA', province: 'MB', isCollege: true, gradProgramsUrl: 'https://www.ucn.ca/academics/programs/' },

  // ── Ontario ───────────────────────────────────────────────────────────────
  { name: 'Seneca Polytechnic', country: 'CA', province: 'ON', isCollege: true, gradProgramsUrl: 'https://www.senecapolytechnic.ca/programs.html' },
  { name: 'Humber Polytechnic', country: 'CA', province: 'ON', isCollege: true, gradProgramsUrl: 'https://humber.ca/programs.html' },
  { name: 'George Brown College', country: 'CA', province: 'ON', isCollege: true, gradProgramsUrl: 'https://www.georgebrown.ca/programs' },
  { name: 'Sheridan College', country: 'CA', province: 'ON', isCollege: true, gradProgramsUrl: 'https://www.sheridancollege.ca/programs' },
  { name: 'Centennial College', country: 'CA', province: 'ON', isCollege: true, gradProgramsUrl: 'https://www.centennialcollege.ca/programs-courses' },
  { name: 'Conestoga College', country: 'CA', province: 'ON', isCollege: true, gradProgramsUrl: 'https://www.conestogac.on.ca/programs' },
  { name: 'Algonquin College', country: 'CA', province: 'ON', isCollege: true, gradProgramsUrl: 'https://www.algonquincollege.com/programs/' },
  { name: 'Fanshawe College', country: 'CA', province: 'ON', isCollege: true, gradProgramsUrl: 'https://www.fanshawec.ca/programs-and-courses' },
  { name: 'Mohawk College', country: 'CA', province: 'ON', isCollege: true, gradProgramsUrl: 'https://www.mohawkcollege.ca/programs' },
  { name: 'Durham College', country: 'CA', province: 'ON', isCollege: true, gradProgramsUrl: 'https://durhamcollege.ca/programs' },
  { name: 'Niagara College', country: 'CA', province: 'ON', isCollege: true, gradProgramsUrl: 'https://www.niagaracollege.ca/programs/' },
  { name: 'Georgian College', country: 'CA', province: 'ON', isCollege: true, gradProgramsUrl: 'https://www.georgiancollege.ca/programs/' },
  { name: 'St. Lawrence College', country: 'CA', province: 'ON', isCollege: true, gradProgramsUrl: 'https://www.stlawrencecollege.ca/programs/' },
  { name: 'Fleming College', country: 'CA', province: 'ON', isCollege: true, gradProgramsUrl: 'https://flemingcollege.ca/programs' },
  { name: 'Lambton College', country: 'CA', province: 'ON', isCollege: true, gradProgramsUrl: 'https://www.lambtoncollege.ca/programs/' },
  { name: 'Loyalist College', country: 'CA', province: 'ON', isCollege: true, gradProgramsUrl: 'https://www.loyalistcollege.com/programs/' },
  { name: 'Cambrian College', country: 'CA', province: 'ON', isCollege: true, gradProgramsUrl: 'https://cambriancollege.ca/programs/' },
  { name: 'Confederation College', country: 'CA', province: 'ON', isCollege: true, gradProgramsUrl: 'https://www.confederationcollege.ca/programs' },
  { name: 'La Cité', country: 'CA', province: 'ON', isCollege: true, gradProgramsUrl: 'https://www.collegelacite.ca/programmes' },
  { name: 'Collège Boréal', country: 'CA', province: 'ON', isCollege: true, gradProgramsUrl: 'https://www.collegeboreal.ca/programmes' },
  { name: 'Canadore College', country: 'CA', province: 'ON', isCollege: true, gradProgramsUrl: 'https://www.canadorecollege.ca/programs' },
  { name: 'Sault College', country: 'CA', province: 'ON', isCollege: true, gradProgramsUrl: 'https://www.saultcollege.ca/programs' },
  { name: 'Northern College', country: 'CA', province: 'ON', isCollege: true, gradProgramsUrl: 'https://www.northerncollege.ca/programs/' },
  { name: 'St. Clair College', country: 'CA', province: 'ON', isCollege: true, gradProgramsUrl: 'https://www.stclaircollege.ca/programs' },

  // ── Quebec ────────────────────────────────────────────────────────────────
  { name: 'Dawson College', country: 'CA', province: 'QC', isCollege: true, gradProgramsUrl: 'https://www.dawsoncollege.qc.ca/programs/' },
  { name: 'Vanier College', country: 'CA', province: 'QC', isCollege: true, gradProgramsUrl: 'https://www.vaniercollege.qc.ca/programs/' },
  { name: 'John Abbott College', country: 'CA', province: 'QC', isCollege: true, gradProgramsUrl: 'https://www.johnabbott.qc.ca/academics/programs/' },
  { name: 'Champlain College', country: 'CA', province: 'QC', isCollege: true, gradProgramsUrl: 'https://www.champlaincollege.qc.ca/programs/' },
  { name: 'Heritage College', country: 'CA', province: 'QC', isCollege: true, gradProgramsUrl: 'https://www.cegep-heritage.qc.ca/programs/' },
  { name: 'Cégep du Vieux Montréal', country: 'CA', province: 'QC', isCollege: true, gradProgramsUrl: 'https://www.cvm.qc.ca/programmes/' },
  { name: 'Cégep de Sherbrooke', country: 'CA', province: 'QC', isCollege: true, gradProgramsUrl: 'https://www.cegepsherbrooke.qc.ca/fr/programmes-etudes' },
  { name: 'Cégep Limoilou', country: 'CA', province: 'QC', isCollege: true, gradProgramsUrl: 'https://www.cegeplimoilou.ca/futurs-etudiants/programmes/' },

  // ── Atlantic ──────────────────────────────────────────────────────────────
  { name: 'Nova Scotia Community College', country: 'CA', province: 'NS', isCollege: true, gradProgramsUrl: 'https://www.nscc.ca/programs-and-courses/programs/index.asp' },
  { name: 'New Brunswick Community College', country: 'CA', province: 'NB', isCollege: true, gradProgramsUrl: 'https://nbcc.ca/programs-courses' },
  { name: 'Collège communautaire du Nouveau-Brunswick', country: 'CA', province: 'NB', isCollege: true, gradProgramsUrl: 'https://ccnb.ca/programmes-et-cours/' },
  { name: 'Holland College', country: 'CA', province: 'PE', isCollege: true, gradProgramsUrl: 'https://www.hollandcollege.com/programs/index.html' },
  { name: 'College of the North Atlantic', country: 'CA', province: 'NL', isCollege: true, gradProgramsUrl: 'https://www.cna.nl.ca/programs-courses/' },
  { name: 'Marine Institute', country: 'CA', province: 'NL', isCollege: true, gradProgramsUrl: 'https://www.mi.mun.ca/programsandcourses/' },

  // ── Territories ───────────────────────────────────────────────────────────
  { name: 'Aurora College', country: 'CA', province: 'NT', isCollege: true, gradProgramsUrl: 'https://www.auroracollege.nt.ca/programs/' },
  { name: 'Yukon University', country: 'CA', province: 'YT', isCollege: true, gradProgramsUrl: 'https://www.yukonu.ca/programs' },
  { name: 'Nunavut Arctic College', country: 'CA', province: 'NU', isCollege: true, gradProgramsUrl: 'https://www.arcticcollege.ca/programs' },
]

// Combined list for convenience
export const ALL_CANADIAN_SCHOOLS: UniversityConfig[] = [
  ...CANADIAN_UNIVERSITIES,
  ...CANADIAN_COLLEGES,
]

// ---------------------------------------------------------------------------
// Firecrawl scraper class
// ---------------------------------------------------------------------------

export class FirecrawlScraper {
  private app: Firecrawl
  private rateLimitMs: number

  constructor(apiKey?: string, rateLimitMs = 500) {
    const key = apiKey || process.env.FIRECRAWL_API_KEY
    if (!key) {
      throw new Error('FIRECRAWL_API_KEY is required. Set it in .env.local or pass it to the constructor.')
    }
    this.app = new Firecrawl({ apiKey: key })
    this.rateLimitMs = rateLimitMs
  }

  /**
   * Discover program page URLs for a university using Firecrawl map.
   */
  async discoverProgramUrls(university: UniversityConfig, limit = 200): Promise<string[]> {
    console.log(`\n🗺️  Mapping programs for ${university.name}...`)

    try {
      const result = await this.app.map(university.gradProgramsUrl, {
        search: university.isCollege ? 'programs courses diplomas certificates' : 'graduate programs',
        limit,
      })

      if (!result.links || result.links.length === 0) {
        console.warn(`  ⚠️  Map failed for ${university.name}`)
        return []
      }

      // Filter to likely program pages (exclude admin, staff, news, etc.)
      const programUrls = result.links
        .map((link: any) => typeof link === 'string' ? link : link.url)
        .filter((url: string) => {
          const lower = url.toLowerCase()
          return !lower.includes('/news') &&
                 !lower.includes('/events') &&
                 !lower.includes('/staff') &&
                 !lower.includes('/faculty/') &&
                 !lower.includes('/contact') &&
                 !lower.includes('/about') &&
                 !lower.includes('/login') &&
                 !lower.includes('/search') &&
                 !lower.includes('.pdf') &&
                 !lower.includes('#')
        })

      console.log(`  Found ${programUrls.length} program URLs (filtered from ${result.links.length})`)
      return programUrls
    } catch (error: any) {
      console.error(`  ✗ Map failed for ${university.name}: ${error.message}`)
      return []
    }
  }

  /**
   * Scrape the main program listing page to extract a table of programs.
   */
  async scrapeProgramList(university: UniversityConfig): Promise<ScrapedProgram[]> {
    console.log(`\n📋 Scraping program list for ${university.name}...`)

    try {
      const result = await this.app.scrape(university.gradProgramsUrl, {
        formats: ['markdown'],
      })

      if (!result.markdown) {
        console.warn(`  ⚠️  Scrape failed for ${university.name}`)
        return []
      }

      const programs = this.parseProgramList(result.markdown, university)
      console.log(`  Found ${programs.length} programs`)
      return programs
    } catch (error: any) {
      console.error(`  ✗ Scrape failed for ${university.name}: ${error.message}`)
      return []
    }
  }

  /**
   * Scrape an individual program page for detailed info including
   * admission requirements.
   */
  async scrapeProgramDetail(url: string, university: UniversityConfig): Promise<Partial<ScrapedProgram> | null> {
    try {
      const result = await this.app.scrape(url, {
        formats: ['markdown'],
      })

      if (!result.markdown) {
        return null
      }

      return this.parseProgramDetail(result.markdown, url, university)
    } catch (error: any) {
      console.warn(`  ⚠️  Failed to scrape ${url}: ${error.message}`)
      return null
    }
  }

  /**
   * Full scrape pipeline for a university:
   * 1. Scrape main program listing
   * 2. For each program with a detail URL, scrape requirements
   */
  async scrapeUniversity(
    university: UniversityConfig,
    options: { maxPrograms?: number; scrapeDetails?: boolean } = {}
  ): Promise<ScrapedProgram[]> {
    const { maxPrograms = 100, scrapeDetails = true } = options

    // Step 1: Get program list from main page
    const programs = await this.scrapeProgramList(university)
    const capped = programs.slice(0, maxPrograms)

    if (!scrapeDetails || capped.length === 0) {
      return capped
    }

    // Step 2: Scrape detail pages for admission requirements
    console.log(`  Scraping details for ${capped.length} programs...`)
    let scraped = 0
    let failed = 0

    for (const program of capped) {
      if (!program.url) continue

      await sleep(this.rateLimitMs)

      const detail = await this.scrapeProgramDetail(program.url, university)
      if (detail) {
        // Merge detail data into program
        if (detail.description) program.description = detail.description
        if (detail.tuition) program.tuition = detail.tuition
        if (detail.admissionRequirements) program.admissionRequirements = detail.admissionRequirements
        if (detail.duration) program.duration = detail.duration
        if (detail.degreeType && program.degreeType === 'Unknown') {
          program.degreeType = detail.degreeType
          program.level = detail.level || program.level
        }
        scraped++
        process.stdout.write('.')
      } else {
        failed++
      }
    }

    console.log(`\n  ✓ Scraped ${scraped} detail pages, ${failed} failed`)
    return capped
  }

  /**
   * Scrape all configured Canadian universities.
   */
  async scrapeAllCanadian(options: {
    maxProgramsPerSchool?: number
    scrapeDetails?: boolean
    provinces?: string[]
    collegesOnly?: boolean
    universitiesOnly?: boolean
  } = {}): Promise<{ university: string; programs: ScrapedProgram[] }[]> {
    const { maxProgramsPerSchool = 50, scrapeDetails = true, provinces, collegesOnly, universitiesOnly } = options

    let universities: UniversityConfig[]
    if (collegesOnly) {
      universities = CANADIAN_COLLEGES
    } else if (universitiesOnly) {
      universities = CANADIAN_UNIVERSITIES
    } else {
      universities = ALL_CANADIAN_SCHOOLS
    }
    if (provinces) {
      universities = universities.filter(u => provinces.includes(u.province || ''))
    }

    const label = collegesOnly ? 'colleges' : universitiesOnly ? 'universities' : 'schools'
    console.log(`🍁 Scraping ${universities.length} Canadian ${label}...\n`)

    const results: { university: string; programs: ScrapedProgram[] }[] = []
    const errors: { university: string; error: string }[] = []

    for (const uni of universities) {
      try {
        const programs = await this.scrapeUniversity(uni, {
          maxPrograms: maxProgramsPerSchool,
          scrapeDetails,
        })
        results.push({ university: uni.name, programs })
      } catch (error: any) {
        console.error(`\n❌ ${uni.name} failed: ${error.message}`)
        errors.push({ university: uni.name, error: error.message })
      }

      // Delay between universities
      await sleep(1000)
    }

    // Summary
    console.log('\n' + '='.repeat(60))
    console.log('📊 SCRAPE SUMMARY')
    console.log('='.repeat(60))
    const total = results.reduce((sum, r) => sum + r.programs.length, 0)
    console.log(`Universities scraped: ${results.length}`)
    console.log(`Total programs found: ${total}`)
    if (errors.length > 0) {
      console.log(`Errors: ${errors.length}`)
      errors.forEach(e => console.warn(`  - ${e.university}: ${e.error}`))
    }
    console.log('='.repeat(60))

    return results
  }

  // ---------------------------------------------------------------------------
  // Parsing helpers
  // ---------------------------------------------------------------------------

  private parseProgramList(markdown: string, university: UniversityConfig): ScrapedProgram[] {
    const programs: ScrapedProgram[] = []

    // Strategy 1: Parse markdown table rows (UBC format)
    // | Specialization | [Program Name (Degree)](url) | Faculty |
    const tableRowRegex = /\|\s*([^|]+?)\s*\|\s*\[([^\]]+)\]\(([^)]+)\)\s*\|\s*([^|]*)\s*\|/g
    let match
    while ((match = tableRowRegex.exec(markdown)) !== null) {
      const [, specialization, programName, url, faculty] = match
      if (programName.toLowerCase().includes('program name')) continue // Skip header

      const degreeType = this.extractDegreeType(programName)
      programs.push({
        university: university.name,
        name: programName.trim(),
        degreeType,
        level: this.inferLevel(degreeType),
        url: this.resolveUrl(url, university.gradProgramsUrl),
        faculty: faculty?.trim() || undefined,
      })
    }

    // Strategy 2: Parse markdown links in lists (UofT, McMaster format)
    // - [Program Name](url)
    if (programs.length === 0) {
      const linkRegex = /\[([^\]]+)\]\((https?:\/\/[^)]+(?:program|degree|graduate|master|phd|doctor|study|diploma|certificate|apprentice|course|credential)[^)]*)\)/gi
      while ((match = linkRegex.exec(markdown)) !== null) {
        const [, name, url] = match
        if (name.length < 5 || name.length > 200) continue
        if (name.toLowerCase().includes('search') || name.toLowerCase().includes('contact')) continue

        const degreeType = this.extractDegreeType(name)
        if (!programs.find(p => p.url === url)) {
          programs.push({
            university: university.name,
            name: name.trim(),
            degreeType,
            level: this.inferLevel(degreeType),
            url,
          })
        }
      }
    }

    // Strategy 3: Any remaining markdown links that look like program pages
    if (programs.length === 0) {
      const anyLinkRegex = /\[([^\]]{5,150})\]\((https?:\/\/[^)]+)\)/g
      while ((match = anyLinkRegex.exec(markdown)) !== null) {
        const [, name, url] = match
        const lower = name.toLowerCase()
        if (lower.includes('skip') || lower.includes('search') || lower.includes('menu') ||
            lower.includes('contact') || lower.includes('home') || lower.includes('news')) continue

        const degreeType = this.extractDegreeType(name)
        if (degreeType !== 'Unknown' && !programs.find(p => p.url === url)) {
          programs.push({
            university: university.name,
            name: name.trim(),
            degreeType,
            level: this.inferLevel(degreeType),
            url,
          })
        }
      }
    }

    // Strategy 4: For colleges — pick up links where the URL contains program-like paths
    // even if degree type is Unknown (colleges often list "Welding", "Nursing" without degree prefix)
    if (programs.length === 0 && university.isCollege) {
      const collegeLinkRegex = /\[([^\]]{5,150})\]\((https?:\/\/[^)]+(?:program|course|credential|diploma|certificate|apprentice)[^)]*)\)/gi
      while ((match = collegeLinkRegex.exec(markdown)) !== null) {
        const [, name, url] = match
        const lower = name.toLowerCase()
        if (lower.includes('skip') || lower.includes('search') || lower.includes('menu') ||
            lower.includes('contact') || lower.includes('home') || lower.includes('news') ||
            lower.includes('apply') || lower.includes('admission') || lower.includes('tuition')) continue

        if (!programs.find(p => p.url === url)) {
          const degreeType = this.extractDegreeType(name)
          programs.push({
            university: university.name,
            name: name.trim(),
            degreeType: degreeType !== 'Unknown' ? degreeType : 'Diploma',
            level: this.inferLevel(degreeType !== 'Unknown' ? degreeType : 'Diploma'),
            url,
          })
        }
      }
    }

    // Strategy 5: For colleges — last resort, pick up any links that look like program names
    if (programs.length === 0 && university.isCollege) {
      const lines = markdown.split('\n')
      for (const line of lines) {
        const linkMatch = line.match(/\[([^\]]{5,100})\]\((https?:\/\/[^)]+)\)/)
        if (!linkMatch) continue
        const [, name, url] = linkMatch
        const lower = name.toLowerCase()
        // Skip navigation/boilerplate
        if (lower.includes('skip') || lower.includes('search') || lower.includes('menu') ||
            lower.includes('contact') || lower.includes('home') || lower.includes('news') ||
            lower.includes('apply') || lower.includes('admission') || lower.includes('tuition') ||
            lower.includes('international') || lower.includes('student life') || lower.includes('about') ||
            lower.includes('login') || lower.includes('faculty') || lower.includes('campus') ||
            lower.includes('library') || lower.includes('support') || lower.includes('services')) continue

        // Must look like it's part of a program listing (in a list, heading, or table)
        if (line.trim().startsWith('-') || line.trim().startsWith('*') || line.trim().startsWith('|') ||
            /^#{1,4}\s/.test(line.trim())) {
          const degreeType = this.extractDegreeType(name)
          if (!programs.find(p => p.url === url)) {
            programs.push({
              university: university.name,
              name: name.trim(),
              degreeType: degreeType !== 'Unknown' ? degreeType : 'Diploma',
              level: this.inferLevel(degreeType !== 'Unknown' ? degreeType : 'Diploma'),
              url,
            })
          }
        }
      }
    }

    // Filter out obvious noise entries
    return programs.filter(p => {
      const lower = p.name.toLowerCase()
      return !lower.includes('skip to') &&
             !lower.includes('main content') &&
             !lower.includes('cookie') &&
             !lower.includes('privacy policy') &&
             !lower.includes('terms of use') &&
             !lower.startsWith('http') &&
             p.name.length >= 5
    })
  }

  private parseProgramDetail(markdown: string, url: string, university: UniversityConfig): Partial<ScrapedProgram> {
    const detail: Partial<ScrapedProgram> = { url }

    // Try to extract degree type from detail page content
    const degreeMatch = markdown.match(/(?:Master of Science|MSc|M\.Sc|Master of Arts|MA|M\.A\.|PhD|Doctor of Philosophy|MBA|Master of Business|MEng|M\.Eng|MEd|M\.Ed|MASc|LLM|MSW|MPH|MPA|MPP|MDS|Graduate Certificate|Graduate Diploma)/i)
    if (degreeMatch) {
      const extractedDegree = this.extractDegreeType(degreeMatch[0])
      if (extractedDegree !== 'Unknown') {
        detail.degreeType = extractedDegree
        detail.level = this.inferLevel(extractedDegree)
      }
    }

    // Extract description (first substantial paragraph)
    const descMatch = markdown.match(/(?:overview|about|description|program)\s*\n+(.{50,500}?)(?:\n\n|\n#)/i)
    if (descMatch) {
      detail.description = descMatch[1].replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').trim()
    }

    // Extract tuition
    const tuitionMatch = markdown.match(/(?:tuition|fees).*?(?:domestic|in[- ]?state).*?\$?([\d,]+(?:\.\d{2})?)/i)
    const intlTuitionMatch = markdown.match(/(?:tuition|fees).*?(?:international|out[- ]?of[- ]?state).*?\$?([\d,]+(?:\.\d{2})?)/i)
    if (tuitionMatch || intlTuitionMatch) {
      detail.tuition = {
        currency: 'CAD',
        domestic: tuitionMatch ? parseFloat(tuitionMatch[1].replace(/,/g, '')) : undefined,
        international: intlTuitionMatch ? parseFloat(intlTuitionMatch[1].replace(/,/g, '')) : undefined,
      }
    }

    // Extract admission requirements
    const reqs: ScrapedProgram['admissionRequirements'] = {}
    let hasReqs = false

    // GPA
    const gpaMatch = markdown.match(/(?:minimum|required).*?(?:GPA|average|grade).*?([\d.]+(?:\s*(?:\/\s*4|\%|B\+|A-))?)/i)
      || markdown.match(/(?:GPA|average|grade).*?(?:minimum|required).*?([\d.]+(?:\s*(?:\/\s*4|\%|B\+|A-))?)/i)
      || markdown.match(/minimum.*?overall.*?average.*?(B\+|A-|[\d.]+%)/i)
    if (gpaMatch) {
      reqs.gpaMinimum = gpaMatch[1].trim()
      hasReqs = true
    }

    // TOEFL
    const toeflMatch = markdown.match(/TOEFL.*?(?:overall|total|minimum|score).*?(\d{2,3})/i)
      || markdown.match(/(?:overall|total|minimum).*?(?:score|requirement).*?(\d{2,3}).*?TOEFL/i)
    if (toeflMatch) {
      reqs.toeflMinimum = parseInt(toeflMatch[1])
      reqs.englishTestRequired = true
      hasReqs = true
    }

    // IELTS
    const ieltsMatch = markdown.match(/IELTS.*?(?:overall|total|minimum|score).*?([\d.]+)/i)
      || markdown.match(/(?:overall|total|minimum).*?(?:score|requirement).*?([\d.]+).*?IELTS/i)
    if (ieltsMatch) {
      reqs.ieltsMinimum = parseFloat(ieltsMatch[1])
      reqs.englishTestRequired = true
      hasReqs = true
    }

    // GRE — only match in admissions/requirements context, not general page text
    const greNotRequired = /GRE.*?(?:not required|not needed|no longer|optional|not accepted|waived)/i.test(markdown)
    const greRequired = /(?:admission|requirement|applic).*?GRE.*?(?:required|must|mandatory)/i.test(markdown)
      || /GRE.*?(?:required|must|mandatory).*?(?:admission|applic)/i.test(markdown)
    if (greRequired || greNotRequired) {
      reqs.greRequired = greRequired && !greNotRequired
      hasReqs = true
    }

    // GMAT
    const gmatRequired = /GMAT.*?(?:required|must|mandatory)/i.test(markdown)
    reqs.gmatRequired = gmatRequired
    if (gmatRequired) hasReqs = true

    // Letters of reference
    const lorMatch = markdown.match(/(\d)\s*(?:letters?\s*of\s*(?:reference|recommendation)|references?\s*(?:required|letters?))/i)
      || markdown.match(/(?:submit|provide|require)\s*(\d)\s*(?:references?|letters?)/i)
    if (lorMatch) {
      reqs.lorCount = parseInt(lorMatch[1])
      hasReqs = true
    }

    // Statement of purpose / interest
    const sopRequired = /(?:statement\s*of\s*(?:purpose|interest|intent)|personal\s*statement|research\s*statement).*?(?:required|must|submit)/i.test(markdown)
      || /(?:required|must|submit).*?(?:statement\s*of\s*(?:purpose|interest|intent)|personal\s*statement)/i.test(markdown)
    if (sopRequired) {
      reqs.sopRequired = true
      hasReqs = true
    }

    // Work experience
    const workExpMatch = markdown.match(/(\d+)\s*(?:years?|yrs?)\s*(?:of\s*)?(?:work|professional|industry)\s*experience/i)
    if (workExpMatch) {
      reqs.workExperience = `${workExpMatch[1]} years minimum`
      hasReqs = true
    }

    // Other requirements (portfolio, interview, prerequisites, volunteer)
    const otherReqs: string[] = []
    if (/portfolio/i.test(markdown)) otherReqs.push('Portfolio required')
    if (/interview/i.test(markdown) && !/no interview/i.test(markdown)) otherReqs.push('Interview may be required')
    if (/prerequisite/i.test(markdown)) {
      const prereqMatch = markdown.match(/prerequisite[s]?[:\s]+([^\n.]{10,200})/i)
      if (prereqMatch) otherReqs.push(`Prerequisites: ${prereqMatch[1].trim()}`)
      else otherReqs.push('Prerequisites apply')
    }
    if (/volunteer/i.test(markdown)) otherReqs.push('Volunteer experience may be considered')
    if (/(?:clinical|practicum|internship)\s*(?:experience|hours)/i.test(markdown)) {
      otherReqs.push('Clinical/practicum experience required')
    }

    if (otherReqs.length > 0) {
      reqs.otherRequirements = otherReqs
      hasReqs = true
    }

    if (hasReqs) {
      detail.admissionRequirements = reqs
    }

    // Duration
    const durationMatch = markdown.match(/(?:duration|length|program\s*length).*?(\d+)\s*(?:months?|years?|semesters?|terms?)/i)
    if (durationMatch) {
      detail.duration = `${durationMatch[1]} ${durationMatch[0].match(/months?|years?|semesters?|terms?/i)?.[0] || 'months'}`
    }

    return detail
  }

  private extractDegreeType(name: string): string {
    const upper = name.toUpperCase()
    if (upper.includes('PHD') || upper.includes('DOCTOR OF PHILOSOPHY') || upper.includes('DOCTORAL')) return 'PhD'
    if (upper.includes('MASTER OF BUSINESS') || upper.includes('MBA')) return 'MBA'
    if (upper.includes('MASTER OF SCIENCE') || upper.includes('MSC') || upper.includes('M.SC')) return 'MSc'
    if (upper.includes('MASTER OF ARTS') || /\bMA\b/.test(upper) || upper.includes('M.A.')) return 'MA'
    if (upper.includes('MASTER OF ENGINEERING') || upper.includes('MENG') || upper.includes('M.ENG')) return 'MEng'
    if (upper.includes('MASTER OF EDUCATION') || upper.includes('MED') || upper.includes('M.ED')) return 'MEd'
    if (upper.includes('MASTER OF APPLIED SCIENCE') || upper.includes('MASC')) return 'MASc'
    if (upper.includes('MASTER OF ARCHITECTURE') || upper.includes('MARCH')) return 'MArch'
    if (upper.includes('MASTER OF LAW') || upper.includes('LLM')) return 'LLM'
    if (upper.includes('MASTER OF SOCIAL WORK') || upper.includes('MSW')) return 'MSW'
    if (upper.includes('MASTER OF PUBLIC') || upper.includes('MPH') || upper.includes('MPA') || upper.includes('MPP')) return 'MPP'
    if (upper.includes('MASTER OF DATA') || upper.includes('MDS')) return 'MDS'
    if (upper.includes('MASTER OF')) return 'Master'
    if (upper.includes('GRADUATE CERTIFICATE') || upper.includes('GCERT')) return 'Graduate Certificate'
    if (upper.includes('GRADUATE DIPLOMA')) return 'Graduate Diploma'
    if (upper.includes('POST-BACCALAUREATE') || upper.includes('POST-BACC')) return 'Post-Baccalaureate'
    if (upper.includes('BACHELOR') || upper.includes('B.SC') || upper.includes('B.A.') || upper.includes('BTECH') || upper.includes('B.TECH')) return 'Bachelor'
    if (upper.includes('APPLIED DEGREE')) return 'Applied Degree'
    if (upper.includes('ADVANCED DIPLOMA')) return 'Advanced Diploma'
    if (upper.includes('POSTGRADUATE') || upper.includes('POST-GRADUATE')) return 'Postgraduate Certificate'
    if (upper.includes('DIPLOMA')) return 'Diploma'
    if (upper.includes('CERTIFICATE')) return 'Certificate'
    if (upper.includes('APPRENTICE')) return 'Apprenticeship'
    return 'Unknown'
  }

  private inferLevel(degreeType: string): 'undergraduate' | 'graduate' | 'professional' {
    const grad = ['PhD', 'MBA', 'MSc', 'MA', 'MEng', 'MEd', 'MASc', 'MArch', 'LLM', 'MSW', 'MPP', 'MDS',
                  'Master', 'Graduate Certificate', 'Graduate Diploma', 'Post-Baccalaureate', 'Postgraduate Certificate']
    const professional = ['MD', 'JD', 'DDS', 'PharmD', 'Applied Degree']
    if (grad.includes(degreeType)) return 'graduate'
    if (professional.includes(degreeType)) return 'professional'
    return 'undergraduate'
  }

  private resolveUrl(url: string, baseUrl: string): string {
    if (url.startsWith('http')) return url
    try {
      return new URL(url, baseUrl).href
    } catch {
      return url
    }
  }
}
