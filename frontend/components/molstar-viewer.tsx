'use client'

import { Atom, Box, CircleDot, Droplets, Eye, EyeOff, Layers3, RefreshCw, RotateCcw, ScanSearch } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import {
  DEFAULT_PROTEIN_VIEWER_SETTINGS,
  type ProteinSceneMode,
  type ProteinViewerSettings,
} from '@/lib/protein-versioning'
import { analyzePdbSpatial, type PdbSpatialAnalysis } from '@/lib/pdb-spatial'
import type { MolecularSelection } from '@/lib/pdb-context'

type MolstarRepresentationLoci = { loci: unknown; repr?: unknown }
type MolstarClickEvent = { current: MolstarRepresentationLoci }

type ViewerMode = ProteinSceneMode
type LoadState = 'loading' | 'ready' | 'error'
type MolstarViewerInstance = {
  dispose: () => void
  handleResize: () => void
  loadMvsData: (data: string, format: 'mvsj', options?: Record<string, unknown>) => Promise<unknown>
  subscribe: <T>(observable: unknown, action: (event: T) => void) => { unsubscribe: () => void }
  plugin: {
    behaviors: { interaction: { click: unknown; selectionMode: { next: (value: boolean) => void } } }
    managers: {
      structure: {
        selection: {
          events: { loci: { add: unknown; clear: unknown } }
        }
      }
      interactivity: {
        setProps: (props: { granularity: 'residue' }) => void
        lociSelects: {
          deselectAll: () => void
          selectOnly: (loci: MolstarRepresentationLoci, applyGranularity?: boolean) => void
        }
      }
    }
  }
}
type MolstarBrowserBundle = {
  Viewer: {
    create: (target: HTMLElement, options?: Record<string, unknown>) => Promise<MolstarViewerInstance>
  }
}

declare global {
  interface Window {
    molstar?: MolstarBrowserBundle
  }
}

export type MolstarViewerProps = {
  structureUrl?: string
  pdbId?: string
  title?: string
  sourceLabel?: string
  height?: number | string
  className?: string
  sceneMode?: ProteinSceneMode
  onSceneModeChange?: (mode: ProteinSceneMode) => void
  viewerSettings?: ProteinViewerSettings
  onViewerSettingsChange?: (settings: ProteinViewerSettings) => void
  onSelectionChange?: (selection: MolecularSelection | null) => void
  selection?: MolecularSelection | null
  editOperations?: string[]
}

const DEFAULT_STRUCTURE_URL = '/structures/1IEP.pdb'
const MOLSTAR_BUNDLE_URL = '/vendor/molstar/molstar.js'
const EMPTY_EDIT_OPERATIONS: string[] = []
let molstarBundlePromise: Promise<MolstarBrowserBundle> | null = null

// Experimental residues with any heavy atom within 5 Å of STI-571 in chain A of 1IEP.
// This is a deterministic geometric selection from the bundled coordinates, not a predicted pocket.
const SITE_RESIDUES = [248, 253, 256, 269, 270, 271, 286, 289, 290, 293, 299, 313, 314, 315, 316, 317, 318, 321, 322, 359, 360, 361, 362, 370, 379, 380, 381, 382]

const modes: Array<{ id: ViewerMode; label: string; detail: string; icon: typeof Box }> = [
  { id: 'complex', label: 'Complex', detail: 'Cartoon + site', icon: Layers3 },
  { id: 'pocket', label: 'Binding site', detail: '5 Å focus', icon: ScanSearch },
  { id: 'surface', label: 'Surface', detail: 'Molecular envelope', icon: Box },
]

function readableError(error: unknown) {
  if (error instanceof Error && error.message) return error.message
  return 'The structural scene could not be initialized.'
}

function loadMolstarBrowserBundle() {
  if (window.molstar) return Promise.resolve(window.molstar)
  if (molstarBundlePromise) return molstarBundlePromise

  molstarBundlePromise = new Promise<MolstarBrowserBundle>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(`script[src="${MOLSTAR_BUNDLE_URL}"]`)
    const script = existing ?? document.createElement('script')

    const onLoad = () => {
      if (window.molstar) resolve(window.molstar)
      else reject(new Error('Mol* loaded without exposing its browser viewer.'))
    }
    const onError = () => reject(new Error('The local Mol* browser bundle could not be loaded.'))

    script.addEventListener('load', onLoad, { once: true })
    script.addEventListener('error', onError, { once: true })
    if (!existing) {
      script.src = MOLSTAR_BUNDLE_URL
      script.async = true
      script.dataset.moleculepilot = 'molstar'
      document.head.appendChild(script)
    }
  })

  return molstarBundlePromise
}

async function createScene(structureUrl: string, mode: ViewerMode, pdbId: string, settings: ProteinViewerSettings, editOperations: string[]) {
  const { createMVSBuilder } = await import('molstar/lib/extensions/mvs/tree/mvs/mvs-builder')
  const builder = createMVSBuilder()
  const computeOperation = editOperations.find((operation) => operation.startsWith('compute:'))
  const computeTool = computeOperation?.split(':')[1]
  const isStandaloneLigand = computeTool === 'prepare_ligand'
  const isDockedComplex = computeTool === 'dock'
  const chainACoordinatesRemoved = editOperations.some((operation) => operation === 'remove_chain:A' || (operation.startsWith('keep_chain:') && operation !== 'keep_chain:A'))
  const isCuratedAblScene = pdbId.toUpperCase() === '1IEP' && !chainACoordinatesRemoved && !isStandaloneLigand
  let spatial: PdbSpatialAnalysis | null = null
  if (isCuratedAblScene && (settings.focusSelection === 'distance_shell' || settings.bondFocus !== 'all')) {
    try {
      const pdb = await fetch(structureUrl).then((response) => {
        if (!response.ok) throw new Error('Could not read structure for spatial selection.')
        return response.text()
      })
      spatial = analyzePdbSpatial(pdb, settings.distanceMinAngstroms, settings.distanceMaxAngstroms)
    } catch {
      spatial = null
    }
  }

  builder.canvas({ background_color: '#081e1e' })
  const structure = builder
    .download({ url: structureUrl })
    .parse({ format: 'pdb' })
    .modelStructure({ ref: `${pdbId.toUpperCase()}-model` })

  const protein = structure.component({ selector: isCuratedAblScene ? { auth_asym_id: 'A' } : 'protein', ref: 'Protein' })
  const waters = structure.component({ selector: 'water', ref: 'Deposited-waters' })

  if (isStandaloneLigand) {
    const molecule = structure.component({ selector: 'all', ref: 'Prepared-ligand' })
    molecule
      .representation({ type: settings.ligandStyle === 'balls' ? 'spacefill' : 'ball_and_stick', size_factor: 0.9, ignore_hydrogens: false, custom: { repr_quality: 'high' } })
      .color({ color: '#f0ad4e' })
      .color({ selector: { type_symbol: 'N' }, color: '#72a8ff' })
      .color({ selector: { type_symbol: 'O' }, color: '#ff6578' })
      .color({ selector: { type_symbol: 'H' }, color: '#edf5f7' })
    molecule.focus({ radius_factor: 1.6, radius_extent: 2 })
    molecule.tooltip({ text: 'Locally prepared explicit-hydrogen ligand conformer' })
    return builder.getState({ title: 'RDKit prepared ligand', description: 'Local ETKDGv3 conformer with explicit hydrogens.' })
  }

  if (settings.waterVisible) {
    waters
      .representation({ type: 'ball_and_stick', size_factor: 0.5, ignore_hydrogens: false, custom: { repr_quality: 'high' } })
      .color({ color: '#9adcf0' })
      .opacity({ opacity: 0.72 })
    waters.tooltip({ text: 'Deposited crystallographic water oxygen · hydrogens are not present in PDB 1IEP' })
  }

  if (!isCuratedAblScene) {
    if (settings.proteinVisible && (mode === 'surface' || settings.proteinRepresentation === 'surface')) {
      protein
        .representation({ type: 'surface', surface_type: 'molecular', custom: { repr_quality: 'high' } })
        .color({ color: '#52718a' })
        .opacity({ opacity: 0.42 })
    } else if (settings.proteinVisible && settings.proteinRepresentation === 'sticks') {
      protein
        .representation({ type: 'ball_and_stick', size_factor: 0.34, ignore_hydrogens: false, custom: { repr_quality: 'high' } })
        .color({ color: '#7f9fb3' })
    } else if (settings.proteinVisible) {
      protein
        .representation({ type: 'cartoon', size_factor: 1.04, custom: { repr_quality: 'high' } })
        .color({ color: '#7f9fb3' })
        .opacity({ opacity: 0.94 })
    }
    if (settings.focusSelection === 'waters' && settings.waterVisible) waters.focus({ radius_factor: 0.8 })
    else protein.focus({ radius_factor: 0.85 })
    protein.tooltip({ text: `${pdbId.toUpperCase()} · experimental protein coordinates` })
    return builder.getState({
      title: `${pdbId.toUpperCase()} · experimental structure`,
      description: 'Experimental structure scene generated locally with MolViewSpec.',
    })
  }

  const ligand = structure.component({
    selector: isDockedComplex ? { auth_asym_id: 'Z', auth_comp_id: 'LIG', auth_seq_id: 1 } : { auth_asym_id: 'A', auth_comp_id: 'STI', auth_seq_id: 201 },
    ref: isDockedComplex ? 'Vina-best-pose' : 'Imatinib-STI',
  })
  const site = structure.component({
    selector: spatial?.residueSelectors.length ? spatial.residueSelectors : SITE_RESIDUES.map((auth_seq_id) => ({ auth_asym_id: 'A', auth_seq_id })),
    ref: spatial ? 'Ligand-distance-shell' : 'Five-angstrom-site',
  })
  const focusedElements = settings.focusSelection === 'oxygen'
    ? ['O']
    : settings.focusSelection === 'carbon'
      ? ['C']
      : settings.focusSelection === 'oxygen_carbon'
        ? ['O', 'C']
        : []
  const elementFocus = focusedElements.length
    ? structure.component({
        selector: [
          ...SITE_RESIDUES.flatMap((auth_seq_id) => focusedElements.map((type_symbol) => ({ auth_asym_id: 'A', auth_seq_id, type_symbol }))),
          ...focusedElements.map((type_symbol) => isDockedComplex ? ({ auth_asym_id: 'Z', auth_comp_id: 'LIG', auth_seq_id: 1, type_symbol }) : ({ auth_asym_id: 'A', auth_comp_id: 'STI', auth_seq_id: 201, type_symbol })),
        ],
        ref: 'Element-focus',
      })
    : null
  const focusedBondAtomIds = settings.bondFocus === 'oh'
    ? spatial?.ohAtomIds ?? []
    : settings.bondFocus === 'ch'
      ? spatial?.chAtomIds ?? []
      : settings.bondFocus === 'oh_ch'
        ? [...new Set([...(spatial?.ohAtomIds ?? []), ...(spatial?.chAtomIds ?? [])])]
        : []
  const bondFocus = focusedBondAtomIds.length
    ? structure.component({ selector: focusedBondAtomIds.map((atom_id) => ({ atom_id })), ref: 'Explicit-bond-focus' })
    : null

  if (settings.proteinVisible && (mode === 'surface' || settings.proteinRepresentation === 'surface')) {
    protein
      .representation({ type: 'surface', surface_type: 'molecular', custom: { repr_quality: 'high' } })
      .color({ color: '#52718a' })
      .opacity({ opacity: 0.35 })
  } else if (settings.proteinVisible && settings.proteinRepresentation === 'sticks') {
    protein
      .representation({ type: 'ball_and_stick', size_factor: 0.3, ignore_hydrogens: false, custom: { repr_quality: 'high' } })
      .color({ color: '#7994a5' })
      .opacity({ opacity: mode === 'pocket' ? 0.22 : 0.72 })
  } else if (settings.proteinVisible) {
    protein
      .representation({ type: 'cartoon', size_factor: 1.04, custom: { repr_quality: 'high' } })
      .color({ color: mode === 'pocket' ? '#557083' : '#7f9fb3' })
      .opacity({ opacity: mode === 'pocket' ? 0.22 : 0.92 })

  }

  if (!elementFocus && settings.bondFocus === 'all' && settings.siteVisible && settings.bondStyle !== 'hidden') {
    const siteRepresentation = settings.bondStyle === 'balls'
      ? site.representation({ type: 'spacefill', size_factor: mode === 'pocket' ? 0.48 : 0.34, ignore_hydrogens: false, custom: { repr_quality: 'high' } })
      : site.representation({ type: 'ball_and_stick', size_factor: mode === 'pocket' ? 0.7 : 0.42, ignore_hydrogens: false, custom: { repr_quality: 'high' } })
    siteRepresentation
      .color({ color: '#61c7ad' })
      .color({ selector: { type_symbol: 'N' }, color: '#70a7ff' })
      .color({ selector: { type_symbol: 'O' }, color: '#ff6f82' })
      .color({ selector: { type_symbol: 'S' }, color: '#ffd166' })
      .opacity({ opacity: mode === 'pocket' ? 0.92 : 0.58 })
  }

  if (!elementFocus && settings.ligandVisible && settings.ligandStyle !== 'hidden') {
    if (settings.ligandStyle === 'cloud') {
      ligand
        .representation({ type: 'surface', surface_type: 'gaussian', size_factor: 1.08, ignore_hydrogens: false, custom: { repr_quality: 'high' } })
        .color({ color: settings.cloudColor as `#${string}` })
        .opacity({ opacity: settings.cloudOpacity })
    } else {
      const ligandRepresentation = settings.ligandStyle === 'balls'
        ? ligand.representation({ type: 'spacefill', size_factor: 0.82, ignore_hydrogens: false, custom: { repr_quality: 'high' } })
        : ligand.representation({ type: 'ball_and_stick', size_factor: mode === 'pocket' ? 1.05 : 0.86, ignore_hydrogens: false, custom: { repr_quality: 'high' } })
      ligandRepresentation
        .color({ color: '#f0ad4e' })
        .color({ selector: { type_symbol: 'N' }, color: '#72a8ff' })
        .color({ selector: { type_symbol: 'O' }, color: '#ff6578' })
        .color({ selector: { type_symbol: 'S' }, color: '#ffd166' })
    }
  }

  if (!elementFocus && settings.bondFocus !== 'all' && bondFocus && settings.bondStyle !== 'hidden') {
    const representation = settings.bondStyle === 'balls'
      ? bondFocus.representation({ type: 'spacefill', size_factor: 0.75, ignore_hydrogens: false, custom: { repr_quality: 'high' } })
      : bondFocus.representation({ type: 'ball_and_stick', size_factor: 0.9, ignore_hydrogens: false, custom: { repr_quality: 'high' } })
    representation
      .color({ color: '#edf5f7' })
      .color({ selector: { type_symbol: 'O' }, color: '#ff5f74' })
      .color({ selector: { type_symbol: 'C' }, color: '#9eb0bd' })
    bondFocus.tooltip({ text: `${settings.bondFocus.toUpperCase().replace('_', ' / ')} bonds in the ${settings.distanceMinAngstroms}–${settings.distanceMaxAngstroms} Å ligand shell` })
  }

  if (elementFocus) {
    elementFocus
      .representation({ type: 'ball_and_stick', size_factor: 0.9, ignore_hydrogens: false, custom: { repr_quality: 'high' } })
      .color({ color: '#aebdca' })
      .color({ selector: { type_symbol: 'O' }, color: '#ff5f74' })
    elementFocus.tooltip({ text: `${focusedElements.join(' / ')} atoms in the 5 Å site and STI-571 · no explicit H atoms in deposited 1IEP` })
  }

  if (elementFocus) elementFocus.focus({ radius_factor: 1.25, radius_extent: 2 })
  else if (bondFocus) bondFocus.focus({ radius_factor: 1.4, radius_extent: 2 })
  else if (settings.focusSelection === 'waters' && settings.waterVisible) waters.focus({ radius_factor: 0.8 })
  else if (settings.focusSelection === 'ligand' && settings.ligandVisible) ligand.focus({ radius_factor: 1.65, radius_extent: 2 })
  else if ((settings.focusSelection === 'site' || settings.focusSelection === 'distance_shell') && settings.siteVisible) site.focus({ radius_factor: 1.35, radius_extent: 2 })
  else if (mode === 'pocket' && settings.ligandVisible) ligand.focus({ radius_factor: 1.65, radius_extent: 2 })
  else protein.focus({ radius_factor: mode === 'surface' ? 0.82 : 0.8 })

  protein.tooltip({ text: 'Abl1 kinase domain · chain A · experimental coordinates' })
  site.tooltip({ text: spatial ? `${spatial.residueCount} residues in the ${spatial.minAngstroms}–${spatial.maxAngstroms} Å STI-571 shell` : 'Residues within 5 Å of STI-571 in the bundled structure' })
  ligand.tooltip({ text: isDockedComplex ? 'AutoDock Vina best-scoring local pose · LIG Z:1' : 'Imatinib · STI-571 · chain A · residue 201' })

  return builder.getState({
    title: isDockedComplex ? `${pdbId.toUpperCase()} · local Vina pose` : `${pdbId.toUpperCase()} · Abl1 kinase with imatinib`,
    description: isDockedComplex ? 'Locally prepared receptor with the best-scoring AutoDock Vina pose.' : 'Curated experimental structure scene generated locally with MolViewSpec.',
  })
}

export function MolstarViewer({
  structureUrl = DEFAULT_STRUCTURE_URL,
  pdbId = '1IEP',
  title = 'Abl1 kinase · imatinib complex',
  sourceLabel = 'X-ray diffraction · 2.1 Å',
  height = '100%',
  className,
  sceneMode,
  onSceneModeChange,
  viewerSettings,
  onViewerSettingsChange,
  onSelectionChange,
  selection,
  editOperations = EMPTY_EDIT_OPERATIONS,
}: MolstarViewerProps) {
  const hostRef = useRef<HTMLDivElement>(null)
  const viewerRef = useRef<MolstarViewerInstance | null>(null)
  const sceneRequestRef = useRef(0)
  const [mode, setMode] = useState<ViewerMode>(sceneMode ?? 'complex')
  const desiredModeRef = useRef<ViewerMode>(sceneMode ?? 'complex')
  const [localSettings, setLocalSettings] = useState<ProteinViewerSettings>({ ...DEFAULT_PROTEIN_VIEWER_SETTINGS })
  const settings = viewerSettings ?? localSettings
  const settingsKey = useMemo(() => JSON.stringify(settings), [settings])
  const editOperationsKey = useMemo(() => JSON.stringify(editOperations), [editOperations])
  const desiredSettingsRef = useRef<ProteinViewerSettings>(settings)
  const onSelectionChangeRef = useRef(onSelectionChange)
  const lastSettingsKeyRef = useRef(settingsKey)
  const [loadState, setLoadState] = useState<LoadState>('loading')
  const [error, setError] = useState('')
  const [retryKey, setRetryKey] = useState(0)
  const isCuratedAblScene = pdbId.toUpperCase() === '1IEP'
  const availableModes = isCuratedAblScene ? modes : modes.filter((item) => item.id !== 'pocket')
  const bondFocusLabel = settings.bondFocus === 'all' ? 'All bonds' : settings.bondFocus.toUpperCase().replace('_', ' / ')
  const shellLabel = settings.focusSelection === 'distance_shell' || settings.bondFocus !== 'all'
    ? `${settings.distanceMinAngstroms}–${settings.distanceMaxAngstroms} Å shell`
    : '5 Å curated site'

  useEffect(() => {
    onSelectionChangeRef.current = onSelectionChange
  }, [onSelectionChange])

  useEffect(() => {
    if (selection || !viewerRef.current) return
    viewerRef.current.plugin.managers.interactivity.lociSelects.deselectAll()
  }, [selection])

  const loadMode = useCallback(async (viewer: MolstarViewerInstance, nextMode: ViewerMode, nextSettings: ProteinViewerSettings) => {
    const request = ++sceneRequestRef.current
    setLoadState('loading')
    setError('')
    const scene = await createScene(structureUrl, nextMode, pdbId, nextSettings, editOperations)
    if (request !== sceneRequestRef.current || viewer !== viewerRef.current) return
    await viewer.loadMvsData(JSON.stringify(scene), 'mvsj', {
      sourceUrl: window.location.href,
      // Derived PDBs are served by a typed local API URL without a .pdb suffix.
      // We explicitly set the parser format above, so Mol* extension heuristics are not useful here.
      sanityChecks: false,
    })
    if (request !== sceneRequestRef.current || viewer !== viewerRef.current) return
    setLoadState('ready')
  }, [editOperations, editOperationsKey, pdbId, structureUrl])

  useEffect(() => {
    const host = hostRef.current
    if (!host) return
    let active = true
    let resizeObserver: ResizeObserver | null = null

    const initialize = async () => {
      try {
        setLoadState('loading')
        setError('')
        const { Viewer } = await loadMolstarBrowserBundle()
        if (!active) return

        const viewer = await Viewer.create(host, {
          layoutIsExpanded: false,
          layoutShowControls: false,
          layoutShowRemoteState: false,
          layoutShowSequence: false,
          layoutShowLog: false,
          layoutShowLeftPanel: false,
          viewportShowReset: false,
          viewportShowScreenshotControls: false,
          viewportShowControls: false,
          viewportShowExpand: false,
          viewportShowToggleFullscreen: false,
          viewportShowSettings: false,
          viewportShowSelectionMode: false,
          viewportShowAnimation: false,
          viewportFocusBehavior: 'secondary-zoom',
          disableAntialiasing: false,
          illumination: true,
          powerPreference: 'high-performance',
          resolutionMode: 'auto',
          transparency: 'wboit',
          viewportBackgroundColor: '#081e1e',
          pdbProvider: 'rcsb',
        })
        if (!active) {
          viewer.dispose()
          return
        }

        viewerRef.current = viewer
        viewer.plugin.behaviors.interaction.selectionMode.next(true)
        viewer.plugin.managers.interactivity.setProps({ granularity: 'residue' })
        const [{ StructureElement, StructureProperties }, { lociLabel }] = await Promise.all([
          import('molstar/lib/mol-model/structure'),
          import('molstar/lib/mol-theme/label'),
        ])
        const selectionFromLabel = (loci: unknown): MolecularSelection | null => {
          const plainLabel = lociLabel(loci as never).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
          const fallback = plainLabel.match(/\|\s*([A-Za-z0-9_])\s*\|\s*([A-Za-z0-9]{1,3})\s+\d+\s+\[auth\s+(-?\d+)\]/i)
          if (!fallback) return null
          const [, chain, rawResidueName, rawResidueNumber] = fallback
          const residueName = rawResidueName.toUpperCase()
          const residueNumber = Number(rawResidueNumber)
          const nonPolymerNames = new Set(['STI', 'LIG', 'HEM', 'ATP', 'ADP', 'GTP', 'GDP', 'NAD', 'FAD'])
          const kind: MolecularSelection['kind'] = residueName === 'HOH'
            ? 'water'
            : nonPolymerNames.has(residueName)
              ? 'ligand'
              : 'residue'
          return { kind, label: `${residueName} ${chain}:${residueNumber}`, chain, residueName, residueNumber, atomName: '', element: '', serial: 0 }
        }
        const safely = <T,>(read: () => T, fallback: T): T => {
          try { return read() } catch { return fallback }
        }
        const publishSelection = (current: MolstarRepresentationLoci, markSelection: boolean) => {
          try {
            if (!StructureElement.Loci.is(current.loci)) {
              const fallbackSelection = selectionFromLabel(current.loci)
              if (!fallbackSelection) {
                viewer.plugin.managers.interactivity.lociSelects.deselectAll()
                onSelectionChangeRef.current?.(null)
                return
              }
              if (markSelection) viewer.plugin.managers.interactivity.lociSelects.selectOnly(current, true)
              onSelectionChangeRef.current?.(fallbackSelection)
              return
            }
            const location = StructureElement.Loci.getFirstLocation(current.loci)
            if (!location) return
            const chain = StructureProperties.chain.auth_asym_id(location) || '_'
            const residueName = StructureProperties.residue.auth_comp_id(location).toUpperCase()
            const residueNumber = StructureProperties.residue.auth_seq_id(location)
            const atomName = safely(() => StructureProperties.atom.auth_atom_id(location), '')
            const element = safely(() => String(StructureProperties.atom.type_symbol(location)).toUpperCase(), '')
            const serial = safely(() => StructureProperties.atom.id(location), 0)
            const entityType = safely(() => StructureProperties.entity.type(location), '')
            const kind: MolecularSelection['kind'] = entityType === 'water'
              ? 'water'
              : entityType === 'non-polymer'
                ? 'ligand'
                : 'residue'
            if (markSelection) viewer.plugin.managers.interactivity.lociSelects.selectOnly(current, true)
            onSelectionChangeRef.current?.({ kind, label: `${residueName} ${chain}:${residueNumber}${atomName ? ` · ${atomName} #${serial}` : ''}`, chain, residueName, residueNumber, atomName, element, serial })
          } catch {
            onSelectionChangeRef.current?.(selectionFromLabel(current.loci))
          }
        }
        // Mol* owns the visual selection. We only mirror its semantic target into
        // React; calling selectOnly here would emit an intermediate clear event
        // and could erase the chat context that was just published.
        viewer.subscribe<MolstarClickEvent>(viewer.plugin.behaviors.interaction.click, ({ current }) => publishSelection(current, false))
        viewer.subscribe<unknown>(viewer.plugin.managers.structure.selection.events.loci.add, (loci) => publishSelection({ loci }, false))
        resizeObserver = new ResizeObserver(() => viewer.handleResize())
        resizeObserver.observe(host)
        await loadMode(viewer, desiredModeRef.current, desiredSettingsRef.current)
      } catch (loadError) {
        if (!active) return
        setError(readableError(loadError))
        setLoadState('error')
      }
    }

    void initialize()
    return () => {
      active = false
      sceneRequestRef.current += 1
      resizeObserver?.disconnect()
      viewerRef.current?.dispose()
      viewerRef.current = null
      host.replaceChildren()
    }
  // mode changes are handled separately so the expensive Mol* UI is not recreated.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadMode, retryKey])

  useEffect(() => {
    if (!sceneMode || sceneMode === mode) return
    desiredModeRef.current = sceneMode
    setMode(sceneMode)
    if (!viewerRef.current) return
    void loadMode(viewerRef.current, sceneMode, desiredSettingsRef.current).catch((loadError) => {
      setError(readableError(loadError))
      setLoadState('error')
    })
  }, [loadMode, mode, sceneMode])

  useEffect(() => {
    desiredSettingsRef.current = settings
    if (lastSettingsKeyRef.current === settingsKey) return
    lastSettingsKeyRef.current = settingsKey
    if (!viewerRef.current) return
    void loadMode(viewerRef.current, sceneMode ?? mode, settings).catch((loadError) => {
      setError(readableError(loadError))
      setLoadState('error')
    })
  }, [loadMode, mode, sceneMode, settings, settingsKey])

  const switchMode = async (nextMode: ViewerMode) => {
    if (nextMode === mode || !viewerRef.current) return
    desiredModeRef.current = nextMode
    setMode(nextMode)
    onSceneModeChange?.(nextMode)
    try {
      await loadMode(viewerRef.current, nextMode, desiredSettingsRef.current)
    } catch (loadError) {
      setError(readableError(loadError))
      setLoadState('error')
    }
  }

  const updateSettings = async (nextSettings: ProteinViewerSettings) => {
    desiredSettingsRef.current = nextSettings
    lastSettingsKeyRef.current = JSON.stringify(nextSettings)
    if (!viewerSettings) setLocalSettings(nextSettings)
    onViewerSettingsChange?.(nextSettings)
    if (!viewerRef.current) return
    try {
      await loadMode(viewerRef.current, sceneMode ?? mode, nextSettings)
    } catch (loadError) {
      setError(readableError(loadError))
      setLoadState('error')
    }
  }

  const stageStyle = { '--molstar-height': typeof height === 'number' ? `${height}px` : height } as CSSProperties

  return (
    <section className={['molstar-stage', className].filter(Boolean).join(' ')} style={stageStyle} aria-label={`Interactive structural biology viewer: ${pdbId}`}>
      <div className="molstar-host" ref={hostRef} />
      <div className="molstar-top-gradient" aria-hidden="true" />

      <header className="molstar-identity">
        <div className="molstar-identity-title">
          <span className={`molstar-live-dot ${loadState === 'ready' ? 'is-ready' : ''}`} />
          <div>
            <p>Experimental structure</p>
            <h2>{title}</h2>
          </div>
        </div>
        <div className="molstar-source">
          <strong>{pdbId}</strong>
          <span>{sourceLabel}</span>
        </div>
      </header>

      <div className="molstar-mode-dock" role="group" aria-label="Structural scene">
        {availableModes.map(({ id, label, detail, icon: Icon }) => (
          <button className={mode === id ? 'is-active' : ''} disabled={loadState === 'loading'} key={id} onClick={() => void switchMode(id)} type="button" aria-pressed={mode === id}>
            <Icon />
            <span><strong>{label}</strong><small>{detail}</small></span>
          </button>
        ))}
      </div>

      <div className="molstar-edit-dock" role="group" aria-label="Scene editor">
        <button aria-label={settings.waterVisible ? 'Hide deposited water molecules' : 'Show deposited water molecules'} aria-pressed={settings.waterVisible} className={settings.waterVisible ? 'is-active' : ''} disabled={loadState === 'loading'} onClick={() => void updateSettings({ ...settings, waterVisible: !settings.waterVisible })} title="Waters: show or hide water oxygen atoms deposited with the experimental PDB. Hydrogen positions are not included in 1IEP." type="button">
          <Droplets /><span>Waters</span>{settings.waterVisible ? <Eye /> : <EyeOff />}
        </button>
        <button aria-label={settings.proteinVisible ? 'Hide protein' : 'Show protein'} aria-pressed={settings.proteinVisible} className={settings.proteinVisible ? 'is-active' : ''} disabled={loadState === 'loading'} onClick={() => void updateSettings({ ...settings, proteinVisible: !settings.proteinVisible })} title="Protein: toggle the chain A representation without changing its coordinates." type="button">
          <Layers3 /><span>Protein</span>{settings.proteinVisible ? <Eye /> : <EyeOff />}
        </button>
        <button aria-label={settings.ligandVisible ? 'Hide ligand' : 'Show ligand'} aria-pressed={settings.ligandVisible} className={settings.ligandVisible ? 'is-active' : ''} disabled={loadState === 'loading'} onClick={() => void updateSettings({ ...settings, ligandVisible: !settings.ligandVisible })} title="Ligand: show or hide the deposited imatinib molecule STI-571." type="button">
          <CircleDot /><span>Ligand</span>{settings.ligandVisible ? <Eye /> : <EyeOff />}
        </button>
        <button aria-label={settings.siteVisible ? 'Hide binding-site residues' : 'Show binding-site residues'} aria-pressed={settings.siteVisible} className={settings.siteVisible ? 'is-active' : ''} disabled={loadState === 'loading'} onClick={() => void updateSettings({ ...settings, siteVisible: !settings.siteVisible })} title={`Site: show or hide protein residues in the current ${shellLabel}. Ask chat for an exact 2–15 Å range.`} type="button">
          <ScanSearch /><span>Site</span>{settings.siteVisible ? <Eye /> : <EyeOff />}
        </button>
        <button aria-label="Focus oxygen and carbon atoms" aria-pressed={settings.focusSelection === 'oxygen_carbon'} className={settings.focusSelection === 'oxygen_carbon' ? 'is-active' : ''} disabled={loadState === 'loading'} onClick={() => void updateSettings({ ...settings, focusSelection: settings.focusSelection === 'oxygen_carbon' ? 'all' : 'oxygen_carbon' })} title="O/C focus: isolate oxygen and carbon atoms in the ligand and 5 Å site. 1IEP has no deposited hydrogen atoms, so O–H and C–H bonds cannot be shown directly." type="button">
          <Atom /><span>O/C focus</span>
        </button>
        <button aria-label="Reset scene edits" disabled={loadState === 'loading'} onClick={() => void updateSettings({ ...DEFAULT_PROTEIN_VIEWER_SETTINGS })} title="Reset the viewer to its default representation. This does not discard the current coordinate revision; use the Git timeline to restore an older PDB." type="button">
          <RotateCcw /><span>Reset</span>
        </button>
      </div>

      <div className="molstar-selection-hud" aria-label="Active molecular selection">
        <div><span>Environment</span><strong>{shellLabel}</strong></div>
        <div><span>Bond filter</span><strong>{bondFocusLabel} · {settings.bondStyle}</strong></div>
        <div><span>Ligand</span><strong>{settings.ligandStyle}{settings.ligandStyle === 'cloud' ? ` · ${Math.round(settings.cloudOpacity * 100)}%` : ''}</strong>{settings.ligandStyle === 'cloud' ? <i style={{ backgroundColor: settings.cloudColor }} /> : null}</div>
      </div>

      <div className="molstar-confidence-hud">
        <CircleDot />
        <div><strong>{editOperations.length ? 'Derived coordinate revision' : 'Experimental coordinates'}</strong><span>{isCuratedAblScene ? `Chain A · STI 201 · ${shellLabel}` : `${pdbId.toUpperCase()} · deposited model`}</span></div>
      </div>

      {loadState === 'loading' ? (
        <div className="molstar-status-layer" role="status">
          <span className="molstar-loader" />
          <strong>Building high-fidelity molecular scene</strong>
          <p>Mol* · WebGL · local experimental coordinates</p>
        </div>
      ) : null}

      {loadState === 'error' ? (
        <div className="molstar-status-layer is-error" role="alert">
          <strong>Viewer unavailable</strong>
          <p>{error}</p>
          <button onClick={() => setRetryKey((value) => value + 1)} type="button"><RefreshCw />Retry viewer</button>
        </div>
      ) : null}
    </section>
  )
}
