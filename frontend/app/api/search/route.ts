export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

type SearchPayload = { source?: unknown; query?: unknown }

async function rcsbSearch(query: string) {
  const response = await fetch('https://search.rcsb.org/rcsbsearch/v2/query', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      query: { type: 'terminal', service: 'full_text', parameters: { value: query } },
      return_type: 'entry',
      request_options: { results_content_type: ['experimental'], paginate: { start: 0, rows: 8 } },
    }),
    signal: AbortSignal.timeout(15_000),
  })
  if (!response.ok) throw new Error('RCSB search did not respond successfully.')
  const data = await response.json() as { result_set?: Array<{ identifier?: string; score?: number }> }
  return (data.result_set ?? []).flatMap((item) => item.identifier ? [{ id: item.identifier, score: item.score, url: `https://www.rcsb.org/structure/${item.identifier}` }] : [])
}

async function pubchemSearch(query: string) {
  const response = await fetch(`https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/name/${encodeURIComponent(query)}/property/Title,IUPACName,CanonicalSMILES,IsomericSMILES,MolecularFormula,MolecularWeight/JSON`, { signal: AbortSignal.timeout(15_000) })
  if (response.status === 404) return []
  if (!response.ok) throw new Error('PubChem search did not respond successfully.')
  const data = await response.json() as { PropertyTable?: { Properties?: Array<Record<string, unknown>> } }
  return (data.PropertyTable?.Properties ?? []).slice(0, 8).map((item) => ({ ...item, url: `https://pubchem.ncbi.nlm.nih.gov/compound/${item.CID}` }))
}

async function chemblSearch(query: string) {
  const response = await fetch(`https://www.ebi.ac.uk/chembl/api/data/molecule/search.json?q=${encodeURIComponent(query)}&limit=8`, { signal: AbortSignal.timeout(15_000) })
  if (!response.ok) throw new Error('ChEMBL search did not respond successfully.')
  const data = await response.json() as { molecules?: Array<Record<string, unknown>> }
  return (data.molecules ?? []).slice(0, 8).map((item) => {
    const structure = item.molecule_structures && typeof item.molecule_structures === 'object' ? item.molecule_structures as Record<string, unknown> : {}
    return {
      chemblId: item.molecule_chembl_id,
      name: item.pref_name,
      type: item.molecule_type,
      maxPhase: item.max_phase,
      canonicalSmiles: structure.canonical_smiles,
      standardInchiKey: structure.standard_inchi_key,
      url: `https://www.ebi.ac.uk/chembl/explore/compound/${item.molecule_chembl_id}`,
    }
  })
}

export async function POST(request: Request) {
  let payload: SearchPayload
  try {
    payload = (await request.json()) as SearchPayload
  } catch {
    return Response.json({ message: 'Send valid JSON.' }, { status: 400 })
  }
  const source = payload.source === 'pubchem' || payload.source === 'chembl' ? payload.source : payload.source === 'rcsb' ? 'rcsb' : null
  const query = typeof payload.query === 'string' ? payload.query.trim().slice(0, 120) : ''
  if (!source || query.length < 2) return Response.json({ message: 'Choose RCSB, PubChem, or ChEMBL and provide a search query.' }, { status: 400 })
  try {
    const results = source === 'rcsb' ? await rcsbSearch(query) : source === 'pubchem' ? await pubchemSearch(query) : await chemblSearch(query)
    return Response.json({ source, query, count: results.length, results, provenance: source === 'rcsb' ? 'RCSB PDB Search API' : source === 'pubchem' ? 'NIH PubChem PUG REST' : 'EMBL-EBI ChEMBL Web Services' })
  } catch (error) {
    return Response.json({ message: error instanceof Error ? error.message : 'External database search failed.' }, { status: 502 })
  }
}
