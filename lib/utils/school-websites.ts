/**
 * Verified school website URLs.
 * Used by import scripts to avoid generating incorrect URLs from school names.
 */
export const SCHOOL_WEBSITES: Record<string, string> = {
  // Canadian Universities - British Columbia
  'University of British Columbia': 'https://www.ubc.ca',
  'Simon Fraser University': 'https://www.sfu.ca',
  'University of Victoria': 'https://www.uvic.ca',
  'University of Northern British Columbia': 'https://www.unbc.ca',
  'Thompson Rivers University': 'https://www.tru.ca',
  'British Columbia Institute of Technology': 'https://www.bcit.ca',
  'Langara College': 'https://langara.ca',
  'Douglas College': 'https://www.douglascollege.ca',
  'Capilano University': 'https://www.capilanou.ca',

  // Canadian Universities - Alberta
  'University of Alberta': 'https://www.ualberta.ca',
  'University of Calgary': 'https://www.ucalgary.ca',
  'University of Lethbridge': 'https://www.ulethbridge.ca',
  'Athabasca University': 'https://www.athabascau.ca',

  // Canadian Universities - Saskatchewan
  'University of Saskatchewan': 'https://www.usask.ca',
  'University of Regina': 'https://www.uregina.ca',

  // Canadian Universities - Manitoba
  'University of Manitoba': 'https://umanitoba.ca',
  'University of Winnipeg': 'https://www.uwinnipeg.ca',
  'Brandon University': 'https://www.brandonu.ca',

  // Canadian Universities - Ontario
  'University of Toronto': 'https://www.utoronto.ca',
  'University of Waterloo': 'https://uwaterloo.ca',
  'Western University': 'https://www.uwo.ca',
  "Queen's University": 'https://www.queensu.ca',
  'McMaster University': 'https://www.mcmaster.ca',
  'University of Ottawa': 'https://www.uottawa.ca',
  'Carleton University': 'https://carleton.ca',
  'York University': 'https://www.yorku.ca',
  'Ryerson University': 'https://www.torontomu.ca',
  'Ryerson University (Toronto Metropolitan University)': 'https://www.torontomu.ca',
  'Toronto Metropolitan University': 'https://www.torontomu.ca',
  'University of Guelph': 'https://www.uoguelph.ca',
  'Brock University': 'https://brocku.ca',
  'University of Windsor': 'https://www.uwindsor.ca',
  'Wilfrid Laurier University': 'https://wlu.ca',
  'Trent University': 'https://www.trentu.ca',
  'Lakehead University': 'https://www.lakeheadu.ca',
  'Laurentian University': 'https://laurentian.ca',
  'Nipissing University': 'https://www.nipissingu.ca',
  'Ontario Tech University': 'https://ontariotechu.ca',
  'George Brown College': 'https://www.georgebrown.ca',
  'Seneca College': 'https://www.senecacollege.ca',

  // Canadian Universities - Quebec
  'McGill University': 'https://www.mcgill.ca',
  'Concordia University': 'https://www.concordia.ca',
  'Université de Montréal': 'https://www.umontreal.ca',
  'Université Laval': 'https://www.ulaval.ca',
  'Université de Sherbrooke': 'https://www.usherbrooke.ca',
  'HEC Montréal': 'https://www.hec.ca',

  // Canadian Universities - Atlantic
  'Dalhousie University': 'https://www.dal.ca',
  "Saint Mary's University": 'https://www.smu.ca',
  'Acadia University': 'https://www.acadiau.ca',
  'Cape Breton University': 'https://www.cbu.ca',
  'University of New Brunswick': 'https://www.unb.ca',
  'Mount Allison University': 'https://www.mta.ca',
  'St. Thomas University': 'https://www.stu.ca',
  'Memorial University of Newfoundland': 'https://www.mun.ca',
  'University of Prince Edward Island': 'https://www.upei.ca',

  // US Universities
  'Harvard University': 'https://www.harvard.edu',
  'Yale University': 'https://www.yale.edu',
  'Princeton University': 'https://www.princeton.edu',
  'Columbia University': 'https://www.columbia.edu',
  'University of Pennsylvania': 'https://www.upenn.edu',
  'Cornell University': 'https://www.cornell.edu',
  'Stanford University': 'https://www.stanford.edu',
  'Massachusetts Institute of Technology': 'https://www.mit.edu',
  'Carnegie Mellon University': 'https://www.cmu.edu',
  'Duke University': 'https://duke.edu',
  'Northwestern University': 'https://www.northwestern.edu',
  'University of Chicago': 'https://www.uchicago.edu',
  'University of California-Berkeley': 'https://www.berkeley.edu',
  'University of California-Los Angeles': 'https://www.ucla.edu',
  'University of Michigan-Ann Arbor': 'https://umich.edu',
  'University of Washington-Seattle Campus': 'https://www.washington.edu',
  'University of Texas at Austin': 'https://www.utexas.edu',
  'University of Illinois Urbana-Champaign': 'https://illinois.edu',
  'Georgia Institute of Technology': 'https://www.gatech.edu',
}

/**
 * Look up verified website URL for a school.
 * Returns null for unknown schools instead of generating a wrong URL.
 */
export function getSchoolWebsite(name: string): string | null {
  // Direct match
  if (SCHOOL_WEBSITES[name]) return SCHOOL_WEBSITES[name]

  // Case-insensitive match
  const lower = name.toLowerCase()
  for (const [key, url] of Object.entries(SCHOOL_WEBSITES)) {
    if (key.toLowerCase() === lower) return url
  }

  return null
}
