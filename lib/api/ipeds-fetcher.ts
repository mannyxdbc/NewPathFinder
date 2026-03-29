// IPEDS data endpoints (for future real CSV download implementation)
const IPEDS_BASE_URL = 'https://nces.ed.gov/ipeds'
const IPEDS_DATA_URL = 'https://nces.ed.gov/ipeds/datacenter/data'

export interface IPEDSInstitution {
  unitId: string
  name: string
  city: string
  state: string
  zip: string
  website: string
  control: 'Public' | 'Private nonprofit' | 'Private for-profit'
  level: string // 4-year, 2-year, etc.
  carnegieClassification: string
}

export interface IPEDSProgram {
  unitId: string
  cipCode: string // Classification of Instructional Programs code
  programName: string
  awardLevel: string // Bachelor's, Master's, Doctoral, etc.
  completions: number
  /** Curated total program tuition in USD. Pending real IPEDS program-level data. */
  tuition?: number
}

export interface IPEDSTuition {
  unitId: string
  year: string
  inStateTuition: number
  outOfStateTuition: number
  inDistrictTuition?: number
  programYear?: string
  feeType?: string
}

export interface IPEDSAdmissions {
  unitId: string
  year: string
  applicants: number
  admitted: number
  enrolled: number
  admissionRate: number
  yieldRate: number
  satMath25: number
  satMath75: number
  satReading25: number
  satReading75: number
  actComposite25: number
  actComposite75: number
  gpaAverage?: number
}

export class IPEDSFetcher {
  // CIP codes for common graduate programs
  private readonly GRADUATE_CIP_CODES = {
    'Computer Science': '11.0701',
    'Business Administration': '52.0201',
    'Engineering': '14.0000',
    'Data Science': '11.0104',
    'Education': '13.0000',
    'Public Health': '51.2201',
    'Psychology': '42.0101',
    'Law': '22.0101',
    'Medicine': '51.1201',
  }

  /**
   * Fetch institutions from IPEDS
   * Since IPEDS doesn't have a real-time REST API, we'll use CSV downloads
   */
  async fetchInstitutions(): Promise<IPEDSInstitution[]> {
    try {
      console.log('📊 Fetching IPEDS institution data...')
      console.warn('⚠️  IPEDS: Using curated institution list (real CSV download not yet implemented)')
      return this.getTopUSUniversities()
    } catch (error: any) {
      console.error(`✗ IPEDS fetchInstitutions failed: ${error.message}`)
      return this.getTopUSUniversities()
    }
  }

  /**
   * Fetch tuition data from IPEDS
   */
  async fetchTuitionData(unitIds: string[]): Promise<IPEDSTuition[]> {
    try {
      console.log('💰 Fetching IPEDS tuition data...')
      console.warn('⚠️  IPEDS: Using curated tuition data (real CSV download not yet implemented)')
      return this.getSampleTuitionData()
    } catch (error: any) {
      console.error(`✗ IPEDS fetchTuitionData failed for unitIds [${unitIds.join(', ')}]: ${error.message}`)
      return []
    }
  }

  /**
   * Fetch completions (programs) data from IPEDS
   */
  async fetchCompletionsData(unitIds: string[]): Promise<IPEDSProgram[]> {
    try {
      console.log('🎓 Fetching IPEDS completions data...')
      console.warn('⚠️  IPEDS: Using curated completions data (real CSV download not yet implemented)')
      return this.getSampleProgramData()
    } catch (error: any) {
      console.error(`✗ IPEDS fetchCompletionsData failed for unitIds [${unitIds.join(', ')}]: ${error.message}`)
      return []
    }
  }

  /**
   * Fetch admissions data from IPEDS
   */
  async fetchAdmissionsData(unitIds: string[]): Promise<IPEDSAdmissions[]> {
    try {
      console.log('📈 Fetching IPEDS admissions data...')
      console.warn('⚠️  IPEDS: Using curated admissions data (real CSV download not yet implemented)')
      return this.getSampleAdmissionsData()
    } catch (error: any) {
      console.error(`✗ IPEDS fetchAdmissionsData failed for unitIds [${unitIds.join(', ')}]: ${error.message}`)
      return []
    }
  }

  /**
   * Get comprehensive data for an institution
   */
  async getInstitutionData(unitId: string) {
    const institutions = await this.fetchInstitutions()
    const institution = institutions.find(i => i.unitId === unitId)
    if (!institution) {
      console.warn(`⚠️  IPEDS: No data found for unitId ${unitId}`)
    }
    const tuition = await this.fetchTuitionData([unitId])
    const programs = await this.fetchCompletionsData([unitId])
    const admissions = await this.fetchAdmissionsData([unitId])

    return {
      institution: institution ?? null,
      tuition: tuition.find(t => t.unitId === unitId) ?? null,
      programs: programs.filter(p => p.unitId === unitId),
      admissions: admissions.find(a => a.unitId === unitId) ?? null,
    }
  }

  // ===========================================================================
  // SAMPLE DATA - Replace with real CSV parsing in production
  // ===========================================================================

  private getTopUSUniversities(): IPEDSInstitution[] {
    return [
      // Ivy League
      {
        unitId: '166027',
        name: 'Harvard University',
        city: 'Cambridge',
        state: 'MA',
        zip: '02138',
        website: 'https://www.harvard.edu',
        control: 'Private nonprofit',
        level: '4-year',
        carnegieClassification: 'R1: Doctoral Universities – Very high research activity',
      },
      {
        unitId: '190150',
        name: 'Stanford University',
        city: 'Stanford',
        state: 'CA',
        zip: '94305',
        website: 'https://www.stanford.edu',
        control: 'Private nonprofit',
        level: '4-year',
        carnegieClassification: 'R1: Doctoral Universities – Very high research activity',
      },
      {
        unitId: '164988',
        name: 'Massachusetts Institute of Technology',
        city: 'Cambridge',
        state: 'MA',
        zip: '02139',
        website: 'https://www.mit.edu',
        control: 'Private nonprofit',
        level: '4-year',
        carnegieClassification: 'R1: Doctoral Universities – Very high research activity',
      },
      {
        unitId: '216339',
        name: 'Yale University',
        city: 'New Haven',
        state: 'CT',
        zip: '06520',
        website: 'https://www.yale.edu',
        control: 'Private nonprofit',
        level: '4-year',
        carnegieClassification: 'R1: Doctoral Universities – Very high research activity',
      },
      {
        unitId: '215062',
        name: 'Princeton University',
        city: 'Princeton',
        state: 'NJ',
        zip: '08544',
        website: 'https://www.princeton.edu',
        control: 'Private nonprofit',
        level: '4-year',
        carnegieClassification: 'R1: Doctoral Universities – Very high research activity',
      },
      {
        unitId: '190415',
        name: 'Columbia University',
        city: 'New York',
        state: 'NY',
        zip: '10027',
        website: 'https://www.columbia.edu',
        control: 'Private nonprofit',
        level: '4-year',
        carnegieClassification: 'R1: Doctoral Universities – Very high research activity',
      },
      {
        unitId: '215293',
        name: 'University of Pennsylvania',
        city: 'Philadelphia',
        state: 'PA',
        zip: '19104',
        website: 'https://www.upenn.edu',
        control: 'Private nonprofit',
        level: '4-year',
        carnegieClassification: 'R1: Doctoral Universities – Very high research activity',
      },
      {
        unitId: '182670',
        name: 'Cornell University',
        city: 'Ithaca',
        state: 'NY',
        zip: '14853',
        website: 'https://www.cornell.edu',
        control: 'Private nonprofit',
        level: '4-year',
        carnegieClassification: 'R1: Doctoral Universities – Very high research activity',
      },

      // Top Public Universities
      {
        unitId: '110635',
        name: 'University of California-Berkeley',
        city: 'Berkeley',
        state: 'CA',
        zip: '94720',
        website: 'https://www.berkeley.edu',
        control: 'Public',
        level: '4-year',
        carnegieClassification: 'R1: Doctoral Universities – Very high research activity',
      },
      {
        unitId: '110662',
        name: 'University of California-Los Angeles',
        city: 'Los Angeles',
        state: 'CA',
        zip: '90095',
        website: 'https://www.ucla.edu',
        control: 'Public',
        level: '4-year',
        carnegieClassification: 'R1: Doctoral Universities – Very high research activity',
      },
      {
        unitId: '170976',
        name: 'University of Michigan-Ann Arbor',
        city: 'Ann Arbor',
        state: 'MI',
        zip: '48109',
        website: 'https://www.umich.edu',
        control: 'Public',
        level: '4-year',
        carnegieClassification: 'R1: Doctoral Universities – Very high research activity',
      },
      {
        unitId: '145637',
        name: 'University of Illinois Urbana-Champaign',
        city: 'Champaign',
        state: 'IL',
        zip: '61820',
        website: 'https://illinois.edu',
        control: 'Public',
        level: '4-year',
        carnegieClassification: 'R1: Doctoral Universities – Very high research activity',
      },
      {
        unitId: '163286',
        name: 'Georgia Institute of Technology',
        city: 'Atlanta',
        state: 'GA',
        zip: '30332',
        website: 'https://www.gatech.edu',
        control: 'Public',
        level: '4-year',
        carnegieClassification: 'R1: Doctoral Universities – Very high research activity',
      },
      {
        unitId: '236948',
        name: 'University of Washington-Seattle Campus',
        city: 'Seattle',
        state: 'WA',
        zip: '98195',
        website: 'https://www.washington.edu',
        control: 'Public',
        level: '4-year',
        carnegieClassification: 'R1: Doctoral Universities – Very high research activity',
      },
      {
        unitId: '228778',
        name: 'University of Texas at Austin',
        city: 'Austin',
        state: 'TX',
        zip: '78712',
        website: 'https://www.utexas.edu',
        control: 'Public',
        level: '4-year',
        carnegieClassification: 'R1: Doctoral Universities – Very high research activity',
      },

      // Top Private Universities
      {
        unitId: '144050',
        name: 'University of Chicago',
        city: 'Chicago',
        state: 'IL',
        zip: '60637',
        website: 'https://www.uchicago.edu',
        control: 'Private nonprofit',
        level: '4-year',
        carnegieClassification: 'R1: Doctoral Universities – Very high research activity',
      },
      {
        unitId: '181464',
        name: 'Northwestern University',
        city: 'Evanston',
        state: 'IL',
        zip: '60208',
        website: 'https://www.northwestern.edu',
        control: 'Private nonprofit',
        level: '4-year',
        carnegieClassification: 'R1: Doctoral Universities – Very high research activity',
      },
      {
        unitId: '155317',
        name: 'Duke University',
        city: 'Durham',
        state: 'NC',
        zip: '27708',
        website: 'https://www.duke.edu',
        control: 'Private nonprofit',
        level: '4-year',
        carnegieClassification: 'R1: Doctoral Universities – Very high research activity',
      },
      {
        unitId: '243744',
        name: 'Carnegie Mellon University',
        city: 'Pittsburgh',
        state: 'PA',
        zip: '15213',
        website: 'https://www.cmu.edu',
        control: 'Private nonprofit',
        level: '4-year',
        carnegieClassification: 'R1: Doctoral Universities – Very high research activity',
      },
    ]
  }

  private getSampleTuitionData(): IPEDSTuition[] {
    return [
      { unitId: '166027', year: '2024-2025', inStateTuition: 54269, outOfStateTuition: 54269 }, // Harvard
      { unitId: '190150', year: '2024-2025', inStateTuition: 62484, outOfStateTuition: 62484 }, // Stanford
      { unitId: '164988', year: '2024-2025', inStateTuition: 60156, outOfStateTuition: 60156 }, // MIT
      { unitId: '216339', year: '2024-2025', inStateTuition: 64700, outOfStateTuition: 64700 }, // Yale
      { unitId: '215062', year: '2024-2025', inStateTuition: 59710, outOfStateTuition: 59710 }, // Princeton
      { unitId: '190415', year: '2024-2025', inStateTuition: 66139, outOfStateTuition: 66139 }, // Columbia
      { unitId: '215293', year: '2024-2025', inStateTuition: 63452, outOfStateTuition: 63452 }, // UPenn
      { unitId: '182670', year: '2024-2025', inStateTuition: 63200, outOfStateTuition: 63200 }, // Cornell
      { unitId: '110635', year: '2024-2025', inStateTuition: 14226, outOfStateTuition: 46326 }, // UC Berkeley
      { unitId: '110662', year: '2024-2025', inStateTuition: 13752, outOfStateTuition: 45852 }, // UCLA
      { unitId: '170976', year: '2024-2025', inStateTuition: 17786, outOfStateTuition: 57273 }, // UMich
      { unitId: '145637', year: '2024-2025', inStateTuition: 17572, outOfStateTuition: 36068 }, // UIUC
      { unitId: '163286', year: '2024-2025', inStateTuition: 12682, outOfStateTuition: 33794 }, // Georgia Tech
      { unitId: '236948', year: '2024-2025', inStateTuition: 12076, outOfStateTuition: 40740 }, // UW
      { unitId: '228778', year: '2024-2025', inStateTuition: 11698, outOfStateTuition: 40996 }, // UT Austin
      { unitId: '144050', year: '2024-2025', inStateTuition: 63801, outOfStateTuition: 63801 }, // UChicago
      { unitId: '181464', year: '2024-2025', inStateTuition: 64887, outOfStateTuition: 64887 }, // Northwestern
      { unitId: '155317', year: '2024-2025', inStateTuition: 63054, outOfStateTuition: 63054 }, // Duke
      { unitId: '243744', year: '2024-2025', inStateTuition: 62260, outOfStateTuition: 62260 }, // CMU
    ]
  }

  private getSampleProgramData(): IPEDSProgram[] {
    const programs: IPEDSProgram[] = []

    // Curated grad program tuition (total program cost, USD, 2024-2025).
    // Sourced from each school's published graduate tuition pages.
    // Keyed by unitId → { programType → totalCost }
    // TODO: Replace with live IPEDS program-level data when available.
    const GRAD_TUITION_MAP: Record<string, Record<string, number>> = {
      '166027': { MBA: 115000, CS: 52000, Engineering: 52000, DataScience: 52000 },  // Harvard
      '190150': { MBA: 124488, CS: 62484, Engineering: 62484, DataScience: 62484 },  // Stanford
      '164988': { MBA: 115800, CS: 58000, Engineering: 58000, DataScience: 58000 },  // MIT
      '216339': { MBA: 121440, CS: 44000, Engineering: 44000, DataScience: 44000 },  // Yale
      '215062': { MBA: 0,      CS: 56000, Engineering: 56000, DataScience: 56000 },  // Princeton (no MBA)
      '190415': { MBA: 133184, CS: 60000, Engineering: 60000, DataScience: 60000 },  // Columbia
      '215293': { MBA: 126904, CS: 52000, Engineering: 52000, DataScience: 52000 },  // UPenn (Wharton/SEAS)
      '182670': { MBA: 126700, CS: 60000, Engineering: 60000, DataScience: 60000 },  // Cornell
      '110635': { MBA: 133700, CS: 72000, Engineering: 72000, DataScience: 72000 },  // UC Berkeley
      '110662': { MBA: 125000, CS: 55000, Engineering: 55000, DataScience: 55000 },  // UCLA
      '170976': { MBA: 118000, CS: 92000, Engineering: 92000, DataScience: 92000 },  // UMich
      '145637': { MBA: 68000,  CS: 54000, Engineering: 54000, DataScience: 54000 },  // UIUC
      '163286': { MBA: 37000,  CS: 9000,  Engineering: 45000, DataScience: 9000  },  // Georgia Tech (OMSCS $9k)
      '236948': { MBA: 60000,  CS: 33000, Engineering: 33000, DataScience: 33000 },  // UW
      '228778': { MBA: 75000,  CS: 24000, Engineering: 24000, DataScience: 24000 },  // UT Austin
      '144050': { MBA: 132000, CS: 51000, Engineering: 51000, DataScience: 51000 },  // UChicago
      '181464': { MBA: 132000, CS: 42000, Engineering: 42000, DataScience: 42000 },  // Northwestern
      '155317': { MBA: 124000, CS: 52000, Engineering: 52000, DataScience: 52000 },  // Duke
      '243744': { MBA: 120000, CS: 58000, Engineering: 58000, DataScience: 58000 },  // CMU
    }

    // Programs offered per institution (Princeton has no MBA; not all schools offer all degrees)
    const INSTITUTION_PROGRAMS: Record<string, Array<{cipCode: string, name: string, type: string, completions: number}>> = {
      default: [
        { cipCode: '52.0201', name: 'Business Administration', type: 'MBA', completions: 280 },
        { cipCode: '11.0701', name: 'Computer Science', type: 'CS', completions: 145 },
        { cipCode: '14.0101', name: 'Engineering', type: 'Engineering', completions: 90 },
        { cipCode: '11.0104', name: 'Data Science', type: 'DataScience', completions: 110 },
      ],
      '215062': [ // Princeton — no MBA program
        { cipCode: '11.0701', name: 'Computer Science', type: 'CS', completions: 80 },
        { cipCode: '14.0101', name: 'Engineering', type: 'Engineering', completions: 75 },
        { cipCode: '11.0104', name: 'Data Science', type: 'DataScience', completions: 60 },
      ],
    }

    const institutions = this.getTopUSUniversities()

    institutions.forEach(inst => {
      const institutionPrograms = INSTITUTION_PROGRAMS[inst.unitId] ?? INSTITUTION_PROGRAMS.default
      const tuitionForSchool = GRAD_TUITION_MAP[inst.unitId] ?? {}

      institutionPrograms.forEach(prog => {
        const tuition = tuitionForSchool[prog.type]
        programs.push({
          unitId: inst.unitId,
          cipCode: prog.cipCode,
          programName: prog.name,
          awardLevel: "Master's degree",
          completions: prog.completions,
          ...(tuition ? { tuition } : {}),
        })
      })
    })

    return programs
  }

  // Graduate program admissions data (curated from published school stats).
  // SAT/ACT fields are undergrad metrics — set to 0; the importer does not insert them.
  // TODO: Replace with live grad admissions data (GRE/GMAT averages by program).
  private getSampleAdmissionsData(): IPEDSAdmissions[] {
    const noUndergradScores = { satMath25: 0, satMath75: 0, satReading25: 0, satReading75: 0, actComposite25: 0, actComposite75: 0 }
    return [
      { unitId: '166027', year: '2024', applicants: 9500,  admitted: 900, enrolled: 730, admissionRate: 9.5, yieldRate: 81, ...noUndergradScores, gpaAverage: 3.7 },
      { unitId: '190150', year: '2024', applicants: 7400,  admitted: 740, enrolled: 590, admissionRate: 10,  yieldRate: 80, ...noUndergradScores, gpaAverage: 3.7 },
      { unitId: '164988', year: '2024', applicants: 8200,  admitted: 820, enrolled: 680, admissionRate: 10,  yieldRate: 83, ...noUndergradScores, gpaAverage: 3.8 },
      { unitId: '243744', year: '2024', applicants: 5500,  admitted: 660, enrolled: 520, admissionRate: 12,  yieldRate: 79, ...noUndergradScores, gpaAverage: 3.6 },
    ]
  }
}
