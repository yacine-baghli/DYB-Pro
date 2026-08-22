# MoleculePilot (local)

An independent, local molecular workbench inspired by modern AI-assisted discovery workflows. It is **not affiliated with, endorsed by, or a copy of PlayMolecule**. The visual design, code, copy, and behavior in this folder are original.

## Included today

- Paste a SMILES string to obtain a local, exploratory structure sketch, formula, approximate mass, basic descriptors, and transparent drug-likeness flags.
- Review a deterministic, local example ranking table and export a Markdown report.
- Look up public PDB entry metadata from RCSB using a 4-character PDB ID.
- Use the optional AI Co-Scientist through a server-side OpenAI Responses API route; the browser never receives your API key.
- Switch among supported OpenAI models and agent skills from the chat interface.
- Use validated agent actions to control Mol*, edit visibility/focus/representation, and materialize real derived PDB revisions.
- Select exact ligand-centered residue shells from 2–15 Å, focus explicit O–H/C–H bonds in that shell, hide sticks, switch the ligand to space-filling atoms, or render a colored Gaussian molecular cloud.
- Remove waters, ligands, chains, or residues; keep only the selected ligand, a 2–15 Å ligand shell, a chain, or the curated 1IEP site; translate a ligand by an explicit vector; or add water/hydrogen at explicit coordinates.
- Prepare proteins locally with PDBFixer/OpenMM: standardize supported residues, add missing heavy atoms and explicit hydrogens at a chosen pH, and write a new PDB.
- Prepare ligands locally with RDKit ETKDGv3 plus MMFF94/UFF and export explicit-hydrogen SDF/PDB artifacts.
- Run reproducible local docking with Meeko + AutoDock Vina, export PDBQT/SDF poses and a combined complex, and calculate a ProLIF residue-interaction fingerprint.
- Run bounded protein-only implicit-solvent molecular dynamics with OpenMM, then calculate backbone RMSD and radius of gyration with MDAnalysis.
- Search official RCSB PDB, NIH PubChem, and EMBL-EBI ChEMBL APIs with explicit source provenance and no paid API key.
- Hash, commit, compare, check out, revert, and export every protein coordinate revision through browser-local Git-style history.
- Browse a candid tool catalog that distinguishes local features from capabilities that require an external validated compute backend.

## Run it

Working directory: `/Users/batikanor2/Documents/development/personal-git/playmolecule-local`

```bash
cd /Users/batikanor2/Documents/development/personal-git/playmolecule-local
npm run dev
```

Open [http://127.0.0.1:3820](http://127.0.0.1:3820).

## Local scientific engines

The reproducible Python environment lives outside source control in `.compute/env`; its specification is tracked in `compute/environment.yml`.

```bash
cd /Users/batikanor2/Documents/development/personal-git/playmolecule-local
brew install micromamba
npm run compute:setup
npm run compute:status
```

Installed engine stack: RDKit, PDBFixer, OpenMM, AutoDock Vina, Meeko, MDAnalysis, ProLIF, Open Babel, Gemmi, and Biopython. Local jobs write immutable, SHA-256-addressed artifacts under the ignored `compute/jobs/` directory. The Next.js server invokes only a strict allowlist of bounded operations; chat text is never executed as shell code.

For a production-like local run:

```bash
cd /Users/batikanor2/Documents/development/personal-git/playmolecule-local
npm run build && npm run start
```

## Optional OpenAI Co-Scientist

1. Rotate/revoke the credential that was pasted into chat; treat it as exposed.
2. Put the replacement in the ignored `.env.local` file:

   ```bash
   OPENAI_API_KEY=your_new_key_here
   OPENAI_MODEL=gpt-4.1-mini
   ```

3. Restart `npm run dev`.

`OPENAI_API_KEY` is read only in `app/api/copilot/route.ts`; it is never named with `NEXT_PUBLIC_`, rendered into the UI, or committed. By default, the assistant receives selected descriptors and workspace state only. Raw SMILES is sent only when the user checks the explicit opt-in box.

## Private remote preview

Every page, asset, and API route is protected by HTTP Basic Authentication when
`APP_BASIC_AUTH_USER` and `APP_BASIC_AUTH_PASSWORD` are configured in the ignored
`.env.local`. A Cloudflare Quick Tunnel can expose the still-local server for a
temporary test session. Stop the tunnel process after testing; Quick Tunnel URLs
are temporary and are not a production deployment.

The tunnel targets a local production build on port `3821`, while the development
server remains on `3820`. This avoids exposing Next.js development HMR WebSockets
through Basic Authentication and gives remote testers the same stable Mol* asset
loading path as a production deployment.

Coordinate edits are deterministic transformations performed by `app/api/structure/route.ts`. The bundled source PDB is immutable. Each derived URL contains the normalized operation list; the returned PDB contains provenance remarks and receives a fresh SHA-256 hash before it is committed to protein history.

Distance shells are computed directly from PDB Cartesian coordinates using nearest heavy-atom distance to the selected STI A:201 ligand. O–H/C–H isolation requires explicit hydrogen records. The bundled X-ray deposition contains none, so those filters honestly return no bonds until exact or externally validated protonation coordinates are added.

## Scope & scientific limitations

This is a research-support interface, not a validated drug-discovery platform. Coordinate edits, PDBFixer preparation, Vina docking, and OpenMM integration are real calculations, but their scientific meaning depends on preparation choices, force fields, protonation/tautomer states, sampling, controls, and expert review. Vina scores are not measured affinities. The starter MD workflow is protein-only, implicit-solvent, and deliberately bounded; it is not an equilibrated production protein–ligand simulation. Added primitive atoms remain unoptimized unless they pass through a preparation workflow. The app does not yet calculate RBFE or perform a commercial chemical-space search. It is not for clinical, diagnostic, therapeutic, or patient-specific decision-making.

Advanced tool cards are intentionally marked as requiring an external validated compute backend rather than showing fabricated scientific output.

## Quality checks

```bash
cd /Users/batikanor2/Documents/development/personal-git/playmolecule-local
npm run typecheck
npm run build
```
