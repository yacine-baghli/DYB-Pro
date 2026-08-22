/**
 * Small, dependency-free helpers for an original local molecular workbench.
 *
 * The parser intentionally accepts a useful subset of SMILES and keeps partial
 * results when it can. It is not a cheminformatics toolkit: all calculated
 * values below are exploratory estimates and are not scientific validation.
 */

export const EXPLORATORY_NOTICE =
  "Exploratory local estimates only — not scientific validation." as const;

export const EXPLORATORY_ESTIMATE_LABEL =
  "Exploratory estimate — not scientific validation." as const;

export type ExploratoryEstimateLabel = typeof EXPLORATORY_ESTIMATE_LABEL;

export type DiagnosticSeverity = "error" | "warning";
export type BondKind = "single" | "double" | "triple" | "aromatic" | "unknown";
export type DrugLikenessRating =
  | "within-simple-range"
  | "mixed"
  | "outside-simple-range"
  | "not-assessed";
export type CandidateFocus = "balanced" | "small" | "polar" | "aromatic";

export interface ChemistryDiagnostic {
  severity: DiagnosticSeverity;
  code: string;
  message: string;
  start?: number;
  end?: number;
}

/** One atom that was recognized while tolerantly scanning a SMILES string. */
export interface AtomToken {
  /** Position among recognized atoms, not a source-character offset. */
  index: number;
  raw: string;
  /** Canonical element symbol, for example `C`, `Cl`, or `N`. */
  element: string;
  aromatic: boolean;
  bracketed: boolean;
  isotope?: number;
  formalCharge: number;
  /** Explicit bracket hydrogens, such as the four in `[NH4+]`. */
  explicitHydrogens: number;
  start: number;
  end: number;
}

export type SmilesLexeme =
  | { kind: "atom"; raw: string; start: number; end: number; atom: AtomToken }
  | { kind: "bond"; raw: string; start: number; end: number; bond: BondKind }
  | { kind: "branch-open"; raw: "("; start: number; end: number }
  | { kind: "branch-close"; raw: ")"; start: number; end: number }
  | { kind: "ring"; raw: string; start: number; end: number; ring: string }
  | { kind: "dot"; raw: "."; start: number; end: number }
  | { kind: "stereo"; raw: string; start: number; end: number }
  | { kind: "invalid"; raw: string; start: number; end: number };

export interface SmilesTokenization {
  input: string;
  /** Whitespace is removed; otherwise this preserves the supplied token text. */
  normalized: string;
  valid: boolean;
  atoms: AtomToken[];
  tokens: SmilesLexeme[];
  diagnostics: ChemistryDiagnostic[];
  notice: typeof EXPLORATORY_NOTICE;
}

export interface SmilesValidation {
  valid: boolean;
  normalized: string;
  errors: ChemistryDiagnostic[];
  warnings: ChemistryDiagnostic[];
  diagnostics: ChemistryDiagnostic[];
  notice: typeof EXPLORATORY_NOTICE;
}

export interface MolecularAtom extends AtomToken {
  /** Stable atom id used by bonds and 2D sketch data. */
  id: number;
  label: string;
}

export interface MolecularBond {
  id: number;
  source: number;
  target: number;
  kind: BondKind;
  /** A display/valence order. Aromatic bonds are represented as 1.5. */
  order: number;
  explicit: boolean;
  ringClosure: boolean;
}

export interface MoleculeComponent {
  id: number;
  atomIds: number[];
  bondIds: number[];
}

export interface MoleculeGraph {
  source: string;
  normalized: string;
  /** Tolerant syntax plus simple obvious-valence validation, not chemical validation. */
  valid: boolean;
  diagnostics: ChemistryDiagnostic[];
  atoms: MolecularAtom[];
  bonds: MolecularBond[];
  components: MoleculeComponent[];
  componentCount: number;
  notice: typeof EXPLORATORY_NOTICE;
}

export interface FormulaEstimate {
  formula: string;
  elementalCounts: Record<string, number>;
  /** Hydrogens inferred from a deliberately simple valence model. */
  estimatedImplicitHydrogens: number;
  molecularWeight: number | null;
  unknownWeightElements: string[];
  label: ExploratoryEstimateLabel;
}

export interface DrugLikenessCriterion {
  key: "molecular-weight" | "log-p" | "h-bond-donors" | "h-bond-acceptors" | "rotatable-bonds";
  label: string;
  value: number | null;
  threshold: string;
  passes: boolean | null;
}

export interface DrugLikeness {
  rating: DrugLikenessRating;
  score: number | null;
  summary: string;
  criteria: DrugLikenessCriterion[];
  label: ExploratoryEstimateLabel;
}

export interface ExploratoryDescriptors {
  atomCount: number;
  heavyAtoms: number;
  heteroAtoms: number;
  aromaticAtoms: number;
  halogenAtoms: number;
  componentCount: number;
  ringCount: number;
  hBondDonors: number;
  hBondAcceptors: number;
  rotatableBonds: number;
  logP: number | null;
  drugLikeness: DrugLikeness;
  flags: AnalysisFlag[];
  label: ExploratoryEstimateLabel;
}

/** A presentational flag; its message always describes a local heuristic. */
export interface AnalysisFlag {
  tone: "positive" | "caution";
  message: string;
}

export interface SketchAtom extends MolecularAtom {
  x: number;
  y: number;
  color: string;
  radius: number;
}

export interface SketchBond extends MolecularBond {
  from: number;
  to: number;
  strokeWidth: number;
  dashed: boolean;
}

/** Minimal, renderer-friendly 2D node shape exposed on `analysis.sketch`. */
export interface SketchNode {
  index: number;
  element: string;
  label: string;
  x: number;
  y: number;
}

/** Minimal, renderer-friendly 2D bond shape exposed on `analysis.sketch`. */
export interface SketchBondData {
  from: number;
  to: number;
  order: number;
}

export interface SketchGraph {
  width: number;
  height: number;
  nodes: SketchNode[];
  bonds: SketchBondData[];
}

interface DetailedSketchGraph {
  atoms: SketchAtom[];
  bonds: SketchBond[];
  width: number;
  height: number;
  viewBox: string;
}

/**
 * The main result shape is intentionally flat for UI code, with detailed
 * objects retained below it for callers that need more context.
 */
export interface MoleculeAnalysis {
  input: string;
  normalized: string;
  valid: boolean;
  error?: string;
  warnings: string[];
  formula: string;
  molecularWeight: number | null;
  heavyAtoms: number;
  heteroAtoms: number;
  hBondDonors: number;
  hBondAcceptors: number;
  rotatableBonds: number;
  ringCount: number;
  logP: number | null;
  /** 0–100 local heuristic score; see `drugLikenessDetails` for its caveats. */
  drugLikeness: number;
  drugLikenessDetails: DrugLikeness;
  flags: AnalysisFlag[];
  atoms: SketchAtom[];
  bonds: SketchBond[];
  atomTokens: AtomToken[];
  diagnostics: ChemistryDiagnostic[];
  graph: MoleculeGraph;
  formulaDetails: FormulaEstimate;
  descriptors: ExploratoryDescriptors;
  sketch: SketchGraph;
  estimateLabel: ExploratoryEstimateLabel;
  notice: typeof EXPLORATORY_NOTICE;
}

export interface ExampleCandidate {
  id: string;
  name: string;
  smiles: string;
  category: string;
  description: string;
  tags: readonly string[];
}

export interface CandidateRankingOptions {
  limit?: number;
  focus?: CandidateFocus;
}

export interface RankedExampleCandidate {
  rank: number;
  name: string;
  smiles: string;
  /** 0–100 local descriptor-similarity heuristic, not a scientific similarity metric. */
  similarity: number;
  /** 0–100 local design heuristic, not a developability or safety prediction. */
  designScore: number;
  note: string;
}

const ATOMIC_WEIGHTS: Readonly<Record<string, number>> = {
  H: 1.008,
  He: 4.003,
  Li: 6.94,
  Be: 9.0122,
  B: 10.81,
  C: 12.011,
  N: 14.007,
  O: 15.999,
  F: 18.998,
  Ne: 20.18,
  Na: 22.99,
  Mg: 24.305,
  Al: 26.982,
  Si: 28.085,
  P: 30.974,
  S: 32.06,
  Cl: 35.45,
  Ar: 39.948,
  K: 39.098,
  Ca: 40.078,
  Sc: 44.956,
  Ti: 47.867,
  V: 50.942,
  Cr: 51.996,
  Mn: 54.938,
  Fe: 55.845,
  Co: 58.933,
  Ni: 58.693,
  Cu: 63.546,
  Zn: 65.38,
  Ga: 69.723,
  Ge: 72.63,
  As: 74.922,
  Se: 78.971,
  Br: 79.904,
  Kr: 83.798,
  Rb: 85.468,
  Sr: 87.62,
  Y: 88.906,
  Zr: 91.224,
  Nb: 92.906,
  Mo: 95.95,
  Ru: 101.07,
  Rh: 102.91,
  Pd: 106.42,
  Ag: 107.87,
  Cd: 112.41,
  In: 114.82,
  Sn: 118.71,
  Sb: 121.76,
  Te: 127.6,
  I: 126.9,
  Xe: 131.29,
  Cs: 132.91,
  Ba: 137.33,
  Pt: 195.08,
  Au: 196.97,
  Hg: 200.59,
  Pb: 207.2,
  Bi: 208.98,
};

const ORGANIC_SUBSET = new Set<string>([
  "B",
  "C",
  "N",
  "O",
  "P",
  "S",
  "F",
  "Cl",
  "Br",
  "I",
  "b",
  "c",
  "n",
  "o",
  "p",
  "s",
]);

const AROMATIC_TWO_LETTER_ELEMENTS = new Set<string>(["as", "se"]);
const HALOGENS = new Set<string>(["F", "Cl", "Br", "I"]);
const METAL_ELEMENTS = new Set<string>([
  "Li",
  "Be",
  "Na",
  "Mg",
  "Al",
  "K",
  "Ca",
  "Sc",
  "Ti",
  "V",
  "Cr",
  "Mn",
  "Fe",
  "Co",
  "Ni",
  "Cu",
  "Zn",
  "Ga",
  "Rb",
  "Sr",
  "Y",
  "Zr",
  "Nb",
  "Mo",
  "Ru",
  "Rh",
  "Pd",
  "Ag",
  "Cd",
  "In",
  "Sn",
  "Cs",
  "Ba",
  "Pt",
  "Au",
  "Hg",
  "Pb",
  "Bi",
]);

const BOND_BY_CHARACTER: Readonly<Record<string, BondKind>> = {
  "-": "single",
  "=": "double",
  "#": "triple",
  ":": "aromatic",
  "/": "single",
  "\\": "single",
};

const BOND_ORDER: Readonly<Record<BondKind, number>> = {
  single: 1,
  double: 2,
  triple: 3,
  aromatic: 1.5,
  unknown: 1,
};

interface ParsedAtom {
  atom: AtomToken;
  length: number;
}

interface PendingBond {
  kind: BondKind;
  explicit: boolean;
  start: number;
}

interface RingOpening {
  atomId: number;
  pendingBond?: PendingBond;
  start: number;
}

interface BranchState {
  anchor: number;
  start: number;
  hasAtom: boolean;
}

interface HydrogenCounts {
  implicit: Map<number, number>;
  total: Map<number, number>;
}

interface Point {
  x: number;
  y: number;
}

interface DescriptorCore {
  atomCount: number;
  heavyAtoms: number;
  heteroAtoms: number;
  aromaticAtoms: number;
  halogenAtoms: number;
  componentCount: number;
  ringCount: number;
  hBondDonors: number;
  hBondAcceptors: number;
  rotatableBonds: number;
  logP: number | null;
  drugLikeness: DrugLikeness;
}

function isUppercaseLetter(value: string): boolean {
  return value >= "A" && value <= "Z";
}

function isLowercaseLetter(value: string): boolean {
  return value >= "a" && value <= "z";
}

function canonicalElementSymbol(value: string): string {
  if (value === "*") {
    return value;
  }

  const first = value.slice(0, 1).toUpperCase();
  const rest = value.slice(1).toLowerCase();
  return `${first}${rest}`;
}

function atomDisplayLabel(atom: AtomToken): string {
  if (atom.bracketed) {
    return atom.raw;
  }

  return atom.aromatic ? atom.element.toLowerCase() : atom.element;
}

function round(value: number, places: number): number {
  const factor = 10 ** places;
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.min(maximum, Math.max(minimum, value));
}

function pushDiagnostic(
  diagnostics: ChemistryDiagnostic[],
  severity: DiagnosticSeverity,
  code: string,
  message: string,
  start?: number,
  end?: number,
): void {
  const diagnostic: ChemistryDiagnostic = { severity, code, message };
  if (start !== undefined) {
    diagnostic.start = start;
  }
  if (end !== undefined) {
    diagnostic.end = end;
  }
  diagnostics.push(diagnostic);
}

function containsError(diagnostics: readonly ChemistryDiagnostic[]): boolean {
  return diagnostics.some((diagnostic) => diagnostic.severity === "error");
}

function parseCharge(decorations: string): number {
  const chargePattern = /([+-])(\d*)/g;
  let formalCharge = 0;
  let match = chargePattern.exec(decorations);

  while (match !== null) {
    const sign = match[1] === "+" ? 1 : -1;
    const digits = match[2] ?? "";
    formalCharge += sign * (digits.length > 0 ? Number(digits) : 1);
    match = chargePattern.exec(decorations);
  }

  return formalCharge;
}

function parseBracketAtom(
  raw: string,
  start: number,
  end: number,
  index: number,
  diagnostics: ChemistryDiagnostic[],
): AtomToken | null {
  const content = raw.slice(1, -1);
  let cursor = 0;
  let isotope: number | undefined;

  const isotopeMatch = /^\d+/.exec(content);
  if (isotopeMatch !== null) {
    isotope = Number(isotopeMatch[0]);
    cursor += isotopeMatch[0].length;
  }

  const first = content[cursor] ?? "";
  if (first.length === 0) {
    pushDiagnostic(
      diagnostics,
      "error",
      "missing-bracket-atom",
      "A bracket expression must contain an atom symbol.",
      start,
      end,
    );
    return null;
  }

  let symbol = "";
  if (first === "*") {
    symbol = "*";
    cursor += 1;
  } else if (isUppercaseLetter(first) || isLowercaseLetter(first)) {
    symbol = first;
    cursor += 1;

    while (cursor < content.length && symbol.length < 3) {
      const next = content[cursor] ?? "";
      if (!isLowercaseLetter(next)) {
        break;
      }
      symbol += next;
      cursor += 1;
    }
  } else {
    pushDiagnostic(
      diagnostics,
      "error",
      "invalid-bracket-atom",
      "The bracket expression does not begin with an atom symbol.",
      start,
      end,
    );
    return null;
  }

  const element = canonicalElementSymbol(symbol);
  const aromatic = symbol !== "*" && symbol === symbol.toLowerCase();
  const decorations = content.slice(cursor);
  const hydrogenMatch = /H(\d*)/.exec(decorations);
  const explicitHydrogens =
    hydrogenMatch === null ? 0 : hydrogenMatch[1]?.length === 0 ? 1 : Number(hydrogenMatch[1]);
  const formalCharge = parseCharge(decorations);

  if (element !== "*" && ATOMIC_WEIGHTS[element] === undefined) {
    pushDiagnostic(
      diagnostics,
      "warning",
      "unknown-element",
      `Element '${element}' is retained as a placeholder; its molecular weight cannot be estimated.`,
      start,
      end,
    );
  }

  const unsupportedDecorations = decorations
    .replace(/@{1,2}(?:TH|AL|SP)?\d*/g, "")
    .replace(/H\d*/g, "")
    .replace(/[+-]+\d*/g, "")
    .replace(/:\d+/g, "");

  if (unsupportedDecorations.length > 0) {
    pushDiagnostic(
      diagnostics,
      "warning",
      "uninterpreted-bracket-decoration",
      `Some bracket details in '${raw}' were retained but not interpreted.`,
      start,
      end,
    );
  }

  const atom: AtomToken = {
    index,
    raw,
    element,
    aromatic,
    bracketed: true,
    formalCharge,
    explicitHydrogens,
    start,
    end,
  };

  if (isotope !== undefined) {
    atom.isotope = isotope;
  }

  return atom;
}

function parseUnbracketedAtom(
  input: string,
  start: number,
  index: number,
  diagnostics: ChemistryDiagnostic[],
): ParsedAtom | null {
  const first = input[start] ?? "";
  const second = input[start + 1] ?? "";

  if (first === "*") {
    return {
      atom: {
        index,
        raw: first,
        element: "*",
        aromatic: false,
        bracketed: false,
        formalCharge: 0,
        explicitHydrogens: 0,
        start,
        end: start + 1,
      },
      length: 1,
    };
  }

  if (isUppercaseLetter(first)) {
    const possibleTwoLetter = isLowercaseLetter(second)
      ? canonicalElementSymbol(`${first}${second}`)
      : "";
    const useTwoLetters = possibleTwoLetter.length > 0 && ATOMIC_WEIGHTS[possibleTwoLetter] !== undefined;
    const raw = useTwoLetters ? `${first}${second}` : first;
    const element = canonicalElementSymbol(raw);

    if (!ORGANIC_SUBSET.has(raw)) {
      pushDiagnostic(
        diagnostics,
        "warning",
        "nonstandard-unbracketed-element",
        `Unbracketed '${raw}' is retained tolerantly; standard SMILES normally brackets this element.`,
        start,
        start + raw.length,
      );
    }

    return {
      atom: {
        index,
        raw,
        element,
        aromatic: false,
        bracketed: false,
        formalCharge: 0,
        explicitHydrogens: 0,
        start,
        end: start + raw.length,
      },
      length: raw.length,
    };
  }

  if (isLowercaseLetter(first)) {
    const possibleTwoLetter = `${first}${second}`;
    const raw = AROMATIC_TWO_LETTER_ELEMENTS.has(possibleTwoLetter) ? possibleTwoLetter : first;

    if (!ORGANIC_SUBSET.has(raw) && !AROMATIC_TWO_LETTER_ELEMENTS.has(raw)) {
      return null;
    }

    return {
      atom: {
        index,
        raw,
        element: canonicalElementSymbol(raw),
        aromatic: true,
        bracketed: false,
        formalCharge: 0,
        explicitHydrogens: 0,
        start,
        end: start + raw.length,
      },
      length: raw.length,
    };
  }

  return null;
}

/**
 * Tolerantly tokenizes a SMILES-like string. It deliberately reports malformed
 * sections instead of throwing so a local UI can still depict the recognized
 * part of an input.
 */
export function tokenizeSmiles(input: string): SmilesTokenization {
  const diagnostics: ChemistryDiagnostic[] = [];
  const atoms: AtomToken[] = [];
  const tokens: SmilesLexeme[] = [];
  let position = 0;

  if (input.trim().length === 0) {
    pushDiagnostic(
      diagnostics,
      "error",
      "empty-input",
      "Enter a SMILES string to inspect a molecule.",
      0,
      input.length,
    );
  }

  while (position < input.length) {
    const character = input[position] ?? "";

    if (/\s/.test(character)) {
      pushDiagnostic(
        diagnostics,
        "warning",
        "whitespace-removed",
        "Whitespace was ignored while reading the SMILES string.",
        position,
        position + 1,
      );
      position += 1;
      continue;
    }

    if (character === "[") {
      const closing = input.indexOf("]", position + 1);
      if (closing === -1) {
        const raw = input.slice(position);
        tokens.push({ kind: "invalid", raw, start: position, end: input.length });
        pushDiagnostic(
          diagnostics,
          "error",
          "unclosed-bracket",
          "A '[' bracket does not have a matching ']'.",
          position,
          input.length,
        );
        break;
      }

      const raw = input.slice(position, closing + 1);
      const atom = parseBracketAtom(raw, position, closing + 1, atoms.length, diagnostics);
      if (atom === null) {
        tokens.push({ kind: "invalid", raw, start: position, end: closing + 1 });
      } else {
        atoms.push(atom);
        tokens.push({ kind: "atom", raw, start: position, end: closing + 1, atom });
      }
      position = closing + 1;
      continue;
    }

    const parsedAtom = parseUnbracketedAtom(input, position, atoms.length, diagnostics);
    if (parsedAtom !== null) {
      atoms.push(parsedAtom.atom);
      tokens.push({
        kind: "atom",
        raw: parsedAtom.atom.raw,
        start: position,
        end: position + parsedAtom.length,
        atom: parsedAtom.atom,
      });
      position += parsedAtom.length;
      continue;
    }

    const bond = BOND_BY_CHARACTER[character];
    if (bond !== undefined) {
      tokens.push({ kind: "bond", raw: character, start: position, end: position + 1, bond });
      position += 1;
      continue;
    }

    if (character === "(") {
      tokens.push({ kind: "branch-open", raw: character, start: position, end: position + 1 });
      position += 1;
      continue;
    }

    if (character === ")") {
      tokens.push({ kind: "branch-close", raw: character, start: position, end: position + 1 });
      position += 1;
      continue;
    }

    if (character === ".") {
      tokens.push({ kind: "dot", raw: character, start: position, end: position + 1 });
      position += 1;
      continue;
    }

    if (/\d/.test(character)) {
      tokens.push({ kind: "ring", raw: character, start: position, end: position + 1, ring: character });
      position += 1;
      continue;
    }

    if (character === "%") {
      const firstDigit = input[position + 1] ?? "";
      const secondDigit = input[position + 2] ?? "";
      if (/\d/.test(firstDigit) && /\d/.test(secondDigit)) {
        const raw = `%${firstDigit}${secondDigit}`;
        tokens.push({ kind: "ring", raw, start: position, end: position + 3, ring: raw });
        position += 3;
      } else {
        tokens.push({ kind: "invalid", raw: character, start: position, end: position + 1 });
        pushDiagnostic(
          diagnostics,
          "error",
          "invalid-ring-label",
          "A '%' ring label must be followed by two digits.",
          position,
          position + 1,
        );
        position += 1;
      }
      continue;
    }

    if (character === "@") {
      const raw = input[position + 1] === "@" ? "@@" : "@";
      tokens.push({ kind: "stereo", raw, start: position, end: position + raw.length });
      position += raw.length;
      continue;
    }

    tokens.push({ kind: "invalid", raw: character, start: position, end: position + 1 });
    pushDiagnostic(
      diagnostics,
      "error",
      "unsupported-character",
      `Unsupported SMILES character '${character}'.`,
      position,
      position + 1,
    );
    position += 1;
  }

  return {
    input,
    normalized: tokens.map((token) => token.raw).join(""),
    valid: !containsError(diagnostics),
    atoms,
    tokens,
    diagnostics,
    notice: EXPLORATORY_NOTICE,
  };
}

function defaultBondKind(left: MolecularAtom | undefined, right: MolecularAtom | undefined): BondKind {
  return left?.aromatic === true && right?.aromatic === true ? "aromatic" : "single";
}

function calculateComponents(atoms: readonly MolecularAtom[], bonds: readonly MolecularBond[]): MoleculeComponent[] {
  const adjacency = new Map<number, number[]>();
  for (const atom of atoms) {
    adjacency.set(atom.id, []);
  }

  for (const bond of bonds) {
    adjacency.get(bond.source)?.push(bond.target);
    adjacency.get(bond.target)?.push(bond.source);
  }

  const visited = new Set<number>();
  const components: MoleculeComponent[] = [];

  for (const atom of atoms) {
    if (visited.has(atom.id)) {
      continue;
    }

    const atomIds: number[] = [];
    const queue: number[] = [atom.id];
    visited.add(atom.id);

    for (let cursor = 0; cursor < queue.length; cursor += 1) {
      const atomId = queue[cursor];
      if (atomId === undefined) {
        continue;
      }
      atomIds.push(atomId);
      const neighbors = adjacency.get(atomId) ?? [];
      for (const neighbor of neighbors) {
        if (!visited.has(neighbor)) {
          visited.add(neighbor);
          queue.push(neighbor);
        }
      }
    }

    atomIds.sort((a, b) => a - b);
    const inComponent = new Set<number>(atomIds);
    const bondIds = bonds
      .filter((bond) => inComponent.has(bond.source) && inComponent.has(bond.target))
      .map((bond) => bond.id);

    components.push({ id: components.length, atomIds, bondIds });
  }

  return components;
}

/** Builds a simple atom/bond graph from the tokenizer output. */
export function buildMoleculeGraph(input: string): MoleculeGraph {
  const tokenization = tokenizeSmiles(input);
  const diagnostics = [...tokenization.diagnostics];
  const atoms: MolecularAtom[] = [];
  const bonds: MolecularBond[] = [];
  const branches: BranchState[] = [];
  const openRings = new Map<string, RingOpening>();
  let currentAtom: number | null = null;
  let pendingBond: PendingBond | undefined;
  let lastToken: SmilesLexeme | undefined;

  const addBond = (
    source: number,
    target: number,
    preferredBond: PendingBond | undefined,
    ringClosure: boolean,
  ): void => {
    if (source === target) {
      pushDiagnostic(
        diagnostics,
        "error",
        "self-bond",
        "A ring label cannot connect an atom to itself.",
        preferredBond?.start,
      );
      return;
    }

    const sourceAtom = atoms[source];
    const targetAtom = atoms[target];
    const kind = preferredBond?.kind ?? defaultBondKind(sourceAtom, targetAtom);
    bonds.push({
      id: bonds.length,
      source,
      target,
      kind,
      order: BOND_ORDER[kind],
      explicit: preferredBond?.explicit === true,
      ringClosure,
    });
  };

  for (const token of tokenization.tokens) {
    lastToken = token;

    if (token.kind === "atom") {
      const atom: MolecularAtom = {
        ...token.atom,
        id: atoms.length,
        label: atomDisplayLabel(token.atom),
      };
      atoms.push(atom);

      if (currentAtom !== null) {
        addBond(currentAtom, atom.id, pendingBond, false);
      }

      for (const branch of branches) {
        branch.hasAtom = true;
      }

      currentAtom = atom.id;
      pendingBond = undefined;
      continue;
    }

    if (token.kind === "bond") {
      if (token.raw === "/" || token.raw === "\\") {
        pushDiagnostic(
          diagnostics,
          "warning",
          "directional-bond-not-rendered",
          "Directional bond notation was retained as a single bond; E/Z stereochemistry is not interpreted locally.",
          token.start,
          token.end,
        );
      }
      if (currentAtom === null) {
        pushDiagnostic(
          diagnostics,
          "error",
          "bond-without-atom",
          `Bond '${token.raw}' is not attached to a preceding atom.`,
          token.start,
          token.end,
        );
      } else if (pendingBond !== undefined) {
        pushDiagnostic(
          diagnostics,
          "error",
          "consecutive-bonds",
          "Two bond symbols appear without an atom between them.",
          token.start,
          token.end,
        );
      }

      pendingBond = { kind: token.bond, explicit: true, start: token.start };
      continue;
    }

    if (token.kind === "branch-open") {
      if (currentAtom === null) {
        pushDiagnostic(
          diagnostics,
          "error",
          "branch-without-atom",
          "A branch must follow an atom.",
          token.start,
          token.end,
        );
      } else {
        branches.push({ anchor: currentAtom, start: token.start, hasAtom: false });
      }
      continue;
    }

    if (token.kind === "branch-close") {
      const branch = branches.pop();
      if (branch === undefined) {
        pushDiagnostic(
          diagnostics,
          "error",
          "unmatched-branch-close",
          "A ')' branch close has no matching '('.",
          token.start,
          token.end,
        );
      } else {
        if (!branch.hasAtom) {
          pushDiagnostic(
            diagnostics,
            "error",
            "empty-branch",
            "A branch must contain at least one atom.",
            branch.start,
            token.end,
          );
        }
        if (pendingBond !== undefined) {
          pushDiagnostic(
            diagnostics,
            "error",
            "dangling-bond",
            "A branch ended while waiting for an atom after a bond symbol.",
            pendingBond.start,
            token.end,
          );
          pendingBond = undefined;
        }
        currentAtom = branch.anchor;
      }
      continue;
    }

    if (token.kind === "dot") {
      if (currentAtom === null) {
        pushDiagnostic(
          diagnostics,
          "error",
          "empty-component",
          "A '.' component separator must follow an atom.",
          token.start,
          token.end,
        );
      }
      if (pendingBond !== undefined) {
        pushDiagnostic(
          diagnostics,
          "error",
          "dangling-bond",
          "A component separator appeared after a bond symbol.",
          pendingBond.start,
          token.end,
        );
        pendingBond = undefined;
      }
      currentAtom = null;
      continue;
    }

    if (token.kind === "ring") {
      if (currentAtom === null) {
        pushDiagnostic(
          diagnostics,
          "error",
          "ring-without-atom",
          `Ring label '${token.raw}' is not attached to an atom.`,
          token.start,
          token.end,
        );
        continue;
      }

      const opening = openRings.get(token.ring);
      if (opening === undefined) {
        openRings.set(token.ring, {
          atomId: currentAtom,
          pendingBond,
          start: token.start,
        });
      } else {
        if (opening.pendingBond !== undefined && pendingBond !== undefined) {
          pushDiagnostic(
            diagnostics,
            "warning",
            "duplicate-ring-bond",
            "Both appearances of a ring label supplied a bond type; the closing bond type was used.",
            token.start,
            token.end,
          );
        }
        addBond(opening.atomId, currentAtom, pendingBond ?? opening.pendingBond, true);
        openRings.delete(token.ring);
      }
      pendingBond = undefined;
      continue;
    }

    if (token.kind === "stereo") {
      pushDiagnostic(
        diagnostics,
        "warning",
        "stereo-not-rendered",
        "Stereochemical notation was retained but is not represented by the simple 2D sketch.",
        token.start,
        token.end,
      );
      continue;
    }
  }

  if (pendingBond !== undefined) {
    pushDiagnostic(
      diagnostics,
      "error",
      "dangling-bond",
      "The SMILES string ends after a bond symbol.",
      pendingBond.start,
      pendingBond.start + 1,
    );
  }

  if (branches.length > 0) {
    for (const branch of branches) {
      pushDiagnostic(
        diagnostics,
        "error",
        "unclosed-branch",
        "A '(' branch does not have a matching ')'.",
        branch.start,
        branch.start + 1,
      );
    }
  }

  for (const [ring, opening] of openRings) {
    pushDiagnostic(
      diagnostics,
      "error",
      "unclosed-ring",
      `Ring label '${ring}' was opened but never closed.`,
      opening.start,
      opening.start + ring.length,
    );
  }

  if (lastToken?.kind === "dot") {
    pushDiagnostic(
      diagnostics,
      "error",
      "trailing-component-separator",
      "The SMILES string cannot end with '.'.",
      lastToken.start,
      lastToken.end,
    );
  }

  if (atoms.length === 0 && !diagnostics.some((diagnostic) => diagnostic.code === "empty-input")) {
    pushDiagnostic(
      diagnostics,
      "error",
      "no-atoms",
      "No recognizable atoms were found in the supplied SMILES string.",
      0,
      input.length,
    );
  }

  validateGraphValences(atoms, bonds, diagnostics);
  const components = calculateComponents(atoms, bonds);
  return {
    source: input,
    normalized: tokenization.normalized,
    valid: !containsError(diagnostics),
    diagnostics,
    atoms,
    bonds,
    components,
    componentCount: components.length,
    notice: EXPLORATORY_NOTICE,
  };
}

/** Performs tokenizer and graph-level validation without throwing. */
export function validateSmiles(input: string): SmilesValidation {
  const graph = buildMoleculeGraph(input);
  const errors = graph.diagnostics.filter((diagnostic) => diagnostic.severity === "error");
  const warnings = graph.diagnostics.filter((diagnostic) => diagnostic.severity === "warning");

  return {
    valid: graph.valid,
    normalized: graph.normalized,
    errors,
    warnings,
    diagnostics: graph.diagnostics,
    notice: EXPLORATORY_NOTICE,
  };
}

function buildBondAdjacency(graph: MoleculeGraph): Map<number, Array<{ atomId: number; bond: MolecularBond }>> {
  const adjacency = new Map<number, Array<{ atomId: number; bond: MolecularBond }>>();
  for (const atom of graph.atoms) {
    adjacency.set(atom.id, []);
  }

  for (const bond of graph.bonds) {
    adjacency.get(bond.source)?.push({ atomId: bond.target, bond });
    adjacency.get(bond.target)?.push({ atomId: bond.source, bond });
  }

  return adjacency;
}

function targetValence(atom: MolecularAtom, bondOrderSum: number): number | null {
  if (atom.bracketed || atom.element === "*" || atom.element === "H") {
    return null;
  }

  // Aromatic S/O/Se are represented with an aromatic valence pattern rather
  // than an implicit hydrogen count (for example, thiophene `s1cccc1`).
  if (atom.aromatic && (atom.element === "O" || atom.element === "S" || atom.element === "Se")) {
    return null;
  }

  switch (atom.element) {
    case "B":
      return 3;
    case "C":
      return 4;
    case "N":
      return atom.formalCharge > 0 ? 4 : atom.formalCharge < 0 ? 2 : 3;
    case "O":
      return atom.formalCharge > 0 ? 3 : atom.formalCharge < 0 ? 1 : 2;
    case "P":
      return bondOrderSum > 3 ? 5 : 3;
    case "S":
      // Do not promote every oxidized sulfur to valence six: that would invent
      // hydrogens for inputs such as dimethyl sulfoxide. Existing bond order is
      // sufficient once sulfur is already hypervalent in the supplied graph.
      return bondOrderSum > 2 ? bondOrderSum : 2;
    case "Si":
      return 4;
    default:
      return null;
  }
}

function maximumSimpleValence(atom: MolecularAtom): number | null {
  // Bracket atoms can deliberately express radicals, unusual valences, or
  // coordination states that this small local parser cannot adjudicate.
  if (atom.bracketed || atom.element === "*" || atom.element === "H") {
    return null;
  }

  switch (atom.element) {
    case "B":
      return 3;
    case "C":
      return 4;
    case "N":
      return atom.formalCharge > 0 ? 4 : 3;
    case "O":
      return atom.formalCharge > 0 ? 3 : 2;
    case "P":
    case "S":
      return 6;
    case "Si":
      return 4;
    case "F":
    case "Cl":
    case "Br":
    case "I":
      return 1;
    default:
      return null;
  }
}

function validateGraphValences(
  atoms: readonly MolecularAtom[],
  bonds: readonly MolecularBond[],
  diagnostics: ChemistryDiagnostic[],
): void {
  const bondOrderSums = new Map<number, number>();
  for (const atom of atoms) {
    bondOrderSums.set(atom.id, 0);
  }
  for (const bond of bonds) {
    bondOrderSums.set(bond.source, (bondOrderSums.get(bond.source) ?? 0) + bond.order);
    bondOrderSums.set(bond.target, (bondOrderSums.get(bond.target) ?? 0) + bond.order);
  }

  for (const atom of atoms) {
    const maximum = maximumSimpleValence(atom);
    const supplied = bondOrderSums.get(atom.id) ?? 0;
    if (maximum !== null && supplied > maximum + Number.EPSILON) {
      pushDiagnostic(
        diagnostics,
        "error",
        "impossible-simple-valence",
        `Atom '${atom.label}' has supplied bond order ${supplied}, above the local simple-valence limit of ${maximum}.`,
        atom.start,
        atom.end,
      );
    }
  }
}

function estimateHydrogenCounts(graph: MoleculeGraph): HydrogenCounts {
  const bondOrderSums = new Map<number, number>();
  for (const atom of graph.atoms) {
    bondOrderSums.set(atom.id, 0);
  }

  for (const bond of graph.bonds) {
    bondOrderSums.set(bond.source, (bondOrderSums.get(bond.source) ?? 0) + bond.order);
    bondOrderSums.set(bond.target, (bondOrderSums.get(bond.target) ?? 0) + bond.order);
  }

  const implicit = new Map<number, number>();
  const total = new Map<number, number>();
  for (const atom of graph.atoms) {
    const valence = targetValence(atom, bondOrderSums.get(atom.id) ?? 0);
    const inferred =
      valence === null ? 0 : Math.max(0, Math.round(valence - (bondOrderSums.get(atom.id) ?? 0)));
    implicit.set(atom.id, inferred);
    total.set(atom.id, inferred + atom.explicitHydrogens);
  }

  return { implicit, total };
}

/**
 * Calculates a Hill-style formula and a rough average molecular weight. Unknown
 * placeholder elements make the weight `null` rather than silently inventing a value.
 */
export function calculateFormula(graph: MoleculeGraph): FormulaEstimate {
  const hydrogenCounts = estimateHydrogenCounts(graph);
  const elementalCounts: Record<string, number> = {};
  let estimatedImplicitHydrogens = 0;

  const addElement = (element: string, amount: number): void => {
    elementalCounts[element] = (elementalCounts[element] ?? 0) + amount;
  };

  for (const atom of graph.atoms) {
    if (atom.element === "*") {
      continue;
    }
    addElement(atom.element, 1);
    const implicitHydrogens = hydrogenCounts.implicit.get(atom.id) ?? 0;
    estimatedImplicitHydrogens += implicitHydrogens;
    if (atom.explicitHydrogens > 0) {
      addElement("H", atom.explicitHydrogens);
    }
  }

  if (estimatedImplicitHydrogens > 0) {
    addElement("H", estimatedImplicitHydrogens);
  }

  const elements = Object.keys(elementalCounts);
  const orderedElements = (() => {
    if (elementalCounts.C !== undefined) {
      const rest = elements.filter((element) => element !== "C" && element !== "H").sort();
      const result = ["C"];
      if (elementalCounts.H !== undefined) {
        result.push("H");
      }
      return [...result, ...rest];
    }
    return elements.sort();
  })();

  const formula = orderedElements
    .map((element) => `${element}${elementalCounts[element] === 1 ? "" : elementalCounts[element]}`)
    .join("");

  const unknownWeightElements = orderedElements.filter((element) => ATOMIC_WEIGHTS[element] === undefined);
  let molecularWeight: number | null = 0;
  if (orderedElements.length === 0 || unknownWeightElements.length > 0) {
    molecularWeight = null;
  } else {
    for (const element of orderedElements) {
      molecularWeight += (ATOMIC_WEIGHTS[element] ?? 0) * (elementalCounts[element] ?? 0);
    }
    molecularWeight = round(molecularWeight, 3);
  }

  return {
    formula,
    elementalCounts,
    estimatedImplicitHydrogens,
    molecularWeight,
    unknownWeightElements,
    label: EXPLORATORY_ESTIMATE_LABEL,
  };
}

function isAmideLikeNitrogen(
  atom: MolecularAtom,
  graph: MoleculeGraph,
  adjacency: Map<number, Array<{ atomId: number; bond: MolecularBond }>>,
): boolean {
  if (atom.element !== "N") {
    return false;
  }

  for (const neighbor of adjacency.get(atom.id) ?? []) {
    const connectedAtom = graph.atoms[neighbor.atomId];
    if (connectedAtom?.element !== "C") {
      continue;
    }

    const hasCarbonylLikeNeighbor = (adjacency.get(connectedAtom.id) ?? []).some((carbonNeighbor) => {
      if (carbonNeighbor.atomId === atom.id || carbonNeighbor.bond.kind !== "double") {
        return false;
      }
      const doubleBondedAtom = graph.atoms[carbonNeighbor.atomId];
      return doubleBondedAtom?.element === "O" || doubleBondedAtom?.element === "S";
    });

    if (hasCarbonylLikeNeighbor) {
      return true;
    }
  }

  return false;
}

function hasDoubleBondedChalcogen(
  atom: MolecularAtom,
  graph: MoleculeGraph,
  adjacency: Map<number, Array<{ atomId: number; bond: MolecularBond }>>,
): boolean {
  return (adjacency.get(atom.id) ?? []).some((neighbor) => {
    if (neighbor.bond.kind !== "double") {
      return false;
    }
    const doubleBondedAtom = graph.atoms[neighbor.atomId];
    return doubleBondedAtom?.element === "O" || doubleBondedAtom?.element === "S";
  });
}

function isAcidicHydroxylOxygen(
  atom: MolecularAtom,
  attachedHydrogens: number,
  graph: MoleculeGraph,
  adjacency: Map<number, Array<{ atomId: number; bond: MolecularBond }>>,
): boolean {
  if (atom.element !== "O" || atom.formalCharge !== 0 || attachedHydrogens === 0) {
    return false;
  }

  return (adjacency.get(atom.id) ?? []).some((neighbor) => {
    if (neighbor.bond.kind !== "single") {
      return false;
    }
    const center = graph.atoms[neighbor.atomId];
    return (
      center !== undefined &&
      (center.element === "C" || center.element === "S" || center.element === "P") &&
      hasDoubleBondedChalcogen(center, graph, adjacency)
    );
  });
}

function isSulfonamideLikeNitrogen(
  atom: MolecularAtom,
  graph: MoleculeGraph,
  adjacency: Map<number, Array<{ atomId: number; bond: MolecularBond }>>,
): boolean {
  if (atom.element !== "N") {
    return false;
  }

  return (adjacency.get(atom.id) ?? []).some((neighbor) => {
    const center = graph.atoms[neighbor.atomId];
    return (
      center !== undefined &&
      (center.element === "S" || center.element === "P") &&
      hasDoubleBondedChalcogen(center, graph, adjacency)
    );
  });
}

function isOxidizedSulfur(
  atom: MolecularAtom,
  graph: MoleculeGraph,
  adjacency: Map<number, Array<{ atomId: number; bond: MolecularBond }>>,
): boolean {
  return atom.element === "S" && hasDoubleBondedChalcogen(atom, graph, adjacency);
}

function bondIsInCycle(graph: MoleculeGraph, excludedBond: MolecularBond): boolean {
  const adjacency = buildBondAdjacency(graph);
  const visited = new Set<number>([excludedBond.source]);
  const queue = [excludedBond.source];

  for (let cursor = 0; cursor < queue.length; cursor += 1) {
    const atomId = queue[cursor];
    if (atomId === undefined) {
      continue;
    }
    for (const neighbor of adjacency.get(atomId) ?? []) {
      if (neighbor.bond.id === excludedBond.id) {
        continue;
      }
      if (neighbor.atomId === excludedBond.target) {
        return true;
      }
      if (!visited.has(neighbor.atomId)) {
        visited.add(neighbor.atomId);
        queue.push(neighbor.atomId);
      }
    }
  }

  return false;
}

function calculateDrugLikeness(
  formula: FormulaEstimate,
  logP: number | null,
  hBondDonors: number,
  hBondAcceptors: number,
  rotatableBonds: number,
  inputIsValid: boolean,
): DrugLikeness {
  const molecularWeight = formula.molecularWeight;
  const criteria: DrugLikenessCriterion[] = [
    {
      key: "molecular-weight",
      label: "Molecular weight",
      value: molecularWeight,
      threshold: "≤ 500 Da",
      passes: molecularWeight === null ? null : molecularWeight <= 500,
    },
    {
      key: "log-p",
      label: "Rough logP",
      value: logP,
      threshold: "≤ 5",
      passes: logP === null ? null : logP <= 5,
    },
    {
      key: "h-bond-donors",
      label: "Estimated H-bond donors",
      value: hBondDonors,
      threshold: "≤ 5",
      passes: hBondDonors <= 5,
    },
    {
      key: "h-bond-acceptors",
      label: "Estimated H-bond acceptors",
      value: hBondAcceptors,
      threshold: "≤ 10",
      passes: hBondAcceptors <= 10,
    },
    {
      key: "rotatable-bonds",
      label: "Estimated rotatable bonds",
      value: rotatableBonds,
      threshold: "≤ 10",
      passes: rotatableBonds <= 10,
    },
  ];

  if (!inputIsValid || molecularWeight === null || logP === null) {
    return {
      rating: "not-assessed",
      score: null,
      summary: !inputIsValid
        ? "Not assessed because the supplied SMILES has validation issues."
        : "Not assessed because this simple parser could not estimate all required values.",
      criteria,
      label: EXPLORATORY_ESTIMATE_LABEL,
    };
  }

  let penalty = 0;
  for (const criterion of criteria) {
    if (criterion.passes === false) {
      penalty += 20;
    }
  }

  const score = clamp(100 - penalty, 0, 100);
  const rating: DrugLikenessRating =
    score >= 80 ? "within-simple-range" : score >= 50 ? "mixed" : "outside-simple-range";

  return {
    rating,
    score,
    summary:
      "A lightweight rule-of-five-style heuristic for exploration only; it is not a pharmacology, safety, or developability assessment.",
    criteria,
    label: EXPLORATORY_ESTIMATE_LABEL,
  };
}

function calculateDescriptorCore(graph: MoleculeGraph, formula: FormulaEstimate): DescriptorCore {
  const adjacency = buildBondAdjacency(graph);
  const hydrogenCounts = estimateHydrogenCounts(graph);
  const atomCount = graph.atoms.length;
  const heavyAtoms = graph.atoms.filter((atom) => atom.element !== "H" && atom.element !== "*").length;
  const heteroAtoms = graph.atoms.filter(
    (atom) => atom.element !== "C" && atom.element !== "H" && atom.element !== "*",
  ).length;
  const aromaticAtoms = graph.atoms.filter((atom) => atom.aromatic).length;
  const halogenAtoms = graph.atoms.filter((atom) => HALOGENS.has(atom.element)).length;
  const ringCount = Math.max(0, graph.bonds.length - graph.atoms.length + graph.componentCount);

  let hBondDonors = 0;
  let hBondAcceptors = 0;
  for (const atom of graph.atoms) {
    const attachedHydrogens = hydrogenCounts.total.get(atom.id) ?? 0;
    if ((atom.element === "N" || atom.element === "O" || atom.element === "S") && attachedHydrogens > 0) {
      hBondDonors += 1;
    }

    if (
      atom.element === "O" &&
      atom.formalCharge <= 0 &&
      !isAcidicHydroxylOxygen(atom, attachedHydrogens, graph, adjacency)
    ) {
      hBondAcceptors += 1;
    } else if (
      atom.element === "N" &&
      atom.formalCharge <= 0 &&
      atom.explicitHydrogens === 0 &&
      !isAmideLikeNitrogen(atom, graph, adjacency) &&
      !isSulfonamideLikeNitrogen(atom, graph, adjacency)
    ) {
      hBondAcceptors += 1;
    } else if (atom.element === "S" && atom.formalCharge <= 0 && !isOxidizedSulfur(atom, graph, adjacency)) {
      hBondAcceptors += 1;
    }
  }

  let rotatableBonds = 0;
  for (const bond of graph.bonds) {
    if (bond.kind !== "single") {
      continue;
    }
    const source = graph.atoms[bond.source];
    const target = graph.atoms[bond.target];
    if (source === undefined || target === undefined || source.element === "H" || target.element === "H") {
      continue;
    }
    if ((adjacency.get(source.id) ?? []).length <= 1 || (adjacency.get(target.id) ?? []).length <= 1) {
      continue;
    }
    if (isAmideLikeNitrogen(source, graph, adjacency) || isAmideLikeNitrogen(target, graph, adjacency)) {
      continue;
    }
    if (bondIsInCycle(graph, bond)) {
      continue;
    }
    rotatableBonds += 1;
  }

  let logP: number | null = null;
  if (heavyAtoms > 0) {
    const carbonAtoms = graph.atoms.filter((atom) => atom.element === "C").length;
    const nitrogenAtoms = graph.atoms.filter((atom) => atom.element === "N").length;
    const oxygenAtoms = graph.atoms.filter((atom) => atom.element === "O").length;
    const sulfurOrPhosphorusAtoms = graph.atoms.filter(
      (atom) => atom.element === "S" || atom.element === "P",
    ).length;
    const chargedAtoms = graph.atoms.filter((atom) => atom.formalCharge !== 0).length;
    const roughLogP =
      0.54 * carbonAtoms +
      0.28 * halogenAtoms +
      0.08 * aromaticAtoms -
      1.15 * (nitrogenAtoms + oxygenAtoms) -
      0.55 * sulfurOrPhosphorusAtoms -
      1.1 * chargedAtoms;
    logP = round(clamp(roughLogP, -4, 9), 1);
  }

  const drugLikeness = calculateDrugLikeness(
    formula,
    logP,
    hBondDonors,
    hBondAcceptors,
    rotatableBonds,
    graph.valid,
  );

  return {
    atomCount,
    heavyAtoms,
    heteroAtoms,
    aromaticAtoms,
    halogenAtoms,
    componentCount: graph.componentCount,
    ringCount,
    hBondDonors,
    hBondAcceptors,
    rotatableBonds,
    logP,
    drugLikeness,
  };
}

function buildFlags(
  graph: MoleculeGraph,
  formula: FormulaEstimate,
  descriptors: DescriptorCore,
): AnalysisFlag[] {
  const flags: AnalysisFlag[] = [
    { tone: "caution", message: EXPLORATORY_NOTICE },
  ];

  if (!graph.valid) {
    flags.push({
      tone: "caution",
      message: "Input has validation issues; depicted atoms and metrics may be partial.",
    });
  } else {
    flags.push({
      tone: "positive",
      message: "Basic SMILES structure parsed locally; review the exploratory limitations below.",
    });
  }
  if (graph.componentCount > 1) {
    flags.push({
      tone: "caution",
      message: "Multiple disconnected components detected (for example, a salt or mixture).",
    });
  }
  if (descriptors.aromaticAtoms > 0) {
    flags.push({
      tone: "caution",
      message: "Aromatic atoms detected; the 2D layout is a simplified sketch.",
    });
  }
  if (graph.atoms.some((atom) => atom.formalCharge !== 0)) {
    flags.push({
      tone: "caution",
      message: "Formal charge detected; pH, protonation, and tautomer effects are not modelled.",
    });
  }
  if (descriptors.halogenAtoms > 0) {
    flags.push({
      tone: "caution",
      message: "Halogen atoms detected; the rough logP heuristic is especially limited here.",
    });
  }
  if (graph.atoms.some((atom) => METAL_ELEMENTS.has(atom.element))) {
    flags.push({
      tone: "caution",
      message: "Metal or metalloid-like chemistry detected; local valence and descriptor estimates are limited.",
    });
  }
  if (formula.unknownWeightElements.length > 0) {
    flags.push({
      tone: "caution",
      message: `No approximate molecular weight is available for: ${formula.unknownWeightElements.join(", ")}.`,
    });
  }
  if (descriptors.ringCount >= 4) {
    flags.push({
      tone: "caution",
      message: "Several cycles are present; ring and flexibility estimates are intentionally simple.",
    });
  }
  if (graph.atoms.length === 0) {
    flags.push({
      tone: "caution",
      message: "No recognizable molecular atoms were available for analysis.",
    });
  }

  return flags;
}

function elementColor(element: string): string {
  switch (element) {
    case "O":
      return "#ef4444";
    case "N":
      return "#2563eb";
    case "S":
      return "#d97706";
    case "P":
      return "#f97316";
    case "F":
    case "Cl":
    case "Br":
    case "I":
      return "#059669";
    case "H":
      return "#94a3b8";
    case "C":
      return "#1f2937";
    default:
      return "#64748b";
  }
}

function squaredDistance(first: Point, second: Point): number {
  const x = first.x - second.x;
  const y = first.y - second.y;
  return x * x + y * y;
}

function selectPosition(origin: Point, angle: number, occupied: Iterable<Point>): Point {
  let distance = 1.25;
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const candidate = {
      x: origin.x + Math.cos(angle) * distance,
      y: origin.y + Math.sin(angle) * distance,
    };
    let collides = false;
    for (const point of occupied) {
      if (squaredDistance(candidate, point) < 0.5) {
        collides = true;
        break;
      }
    }
    if (!collides) {
      return candidate;
    }
    distance += 0.45;
  }

  return {
    x: origin.x + Math.cos(angle) * distance,
    y: origin.y + Math.sin(angle) * distance,
  };
}

function separateOverlappingSketchAtoms(atoms: readonly SketchAtom[]): SketchAtom[] {
  const placed: SketchAtom[] = [];
  const minimumDistanceSquared = 34 * 34;

  for (const atom of atoms) {
    let x = atom.x;
    let y = atom.y;
    let attempt = 0;

    while (
      placed.some((placedAtom) => {
        const deltaX = x - placedAtom.x;
        const deltaY = y - placedAtom.y;
        return deltaX * deltaX + deltaY * deltaY < minimumDistanceSquared;
      }) &&
      attempt < 12
    ) {
      attempt += 1;
      const angle = (atom.id * 1.9 + attempt * 2.4) % (Math.PI * 2);
      const distance = 34 + attempt * 17;
      x = round(atom.x + Math.cos(angle) * distance, 2);
      y = round(atom.y + Math.sin(angle) * distance, 2);
    }

    placed.push({ ...atom, x, y });
  }

  return placed;
}

/**
 * Produces deterministic, renderer-agnostic 2D coordinates. This is a sketch,
 * not a stereochemically correct or optimized molecule depiction.
 */
function createDetailedSketchGraph(source: string | MoleculeGraph): DetailedSketchGraph {
  const graph = typeof source === "string" ? buildMoleculeGraph(source) : source;
  const adjacency = buildBondAdjacency(graph);
  const positions = new Map<number, Point>();
  const incomingAngles = new Map<number, number>();
  const branchAngles = [0, Math.PI / 3, -Math.PI / 3, (2 * Math.PI) / 3, (-2 * Math.PI) / 3, Math.PI];
  let componentOffset = 0;

  for (const component of graph.components) {
    const root = component.atomIds[0];
    if (root === undefined) {
      continue;
    }

    const componentSet = new Set(component.atomIds);
    const localPositions = new Map<number, Point>();
    const queue: number[] = [root];
    localPositions.set(root, { x: 0, y: 0 });

    for (let cursor = 0; cursor < queue.length; cursor += 1) {
      const atomId = queue[cursor];
      if (atomId === undefined) {
        continue;
      }
      const origin = localPositions.get(atomId);
      if (origin === undefined) {
        continue;
      }
      const neighbors = (adjacency.get(atomId) ?? [])
        .filter((neighbor) => componentSet.has(neighbor.atomId))
        .sort((first, second) => first.atomId - second.atomId);
      const incoming = incomingAngles.get(atomId);
      const baseAngle = incoming === undefined ? 0 : incoming + Math.PI;
      let placementIndex = 0;

      for (const neighbor of neighbors) {
        if (localPositions.has(neighbor.atomId)) {
          continue;
        }
        const branchAngle = branchAngles[placementIndex % branchAngles.length] ?? 0;
        const angle = baseAngle + branchAngle;
        placementIndex += 1;
        const point = selectPosition(origin, angle, localPositions.values());
        localPositions.set(neighbor.atomId, point);
        incomingAngles.set(neighbor.atomId, angle);
        queue.push(neighbor.atomId);
      }
    }

    const componentPoints = Array.from(localPositions.values());
    const minX = Math.min(...componentPoints.map((point) => point.x));
    const maxX = Math.max(...componentPoints.map((point) => point.x));
    const minY = Math.min(...componentPoints.map((point) => point.y));
    const maxY = Math.max(...componentPoints.map((point) => point.y));
    const centerY = (minY + maxY) / 2;

    for (const atomId of component.atomIds) {
      const localPoint = localPositions.get(atomId);
      if (localPoint !== undefined) {
        positions.set(atomId, {
          x: componentOffset + (localPoint.x - minX),
          y: localPoint.y - centerY,
        });
      }
    }
    componentOffset += maxX - minX + 3;
  }

  const allPoints = Array.from(positions.values());
  const minY = allPoints.length > 0 ? Math.min(...allPoints.map((point) => point.y)) : 0;
  const xScale = 72;
  const yScale = 72;
  const padding = 42;

  const separatedSketchAtoms = separateOverlappingSketchAtoms(
    graph.atoms.map((atom) => {
      const point = positions.get(atom.id) ?? { x: 0, y: 0 };
      return {
        ...atom,
        x: round(point.x * xScale + padding, 2),
        y: round((point.y - minY) * yScale + padding, 2),
        color: elementColor(atom.element),
        radius: atom.element === "H" ? 10 : 14,
      };
    }),
  );

  const minimumSketchX =
    separatedSketchAtoms.length > 0 ? Math.min(...separatedSketchAtoms.map((atom) => atom.x)) : 0;
  const minimumSketchY =
    separatedSketchAtoms.length > 0 ? Math.min(...separatedSketchAtoms.map((atom) => atom.y)) : 0;
  const xOffset = minimumSketchX < padding ? padding - minimumSketchX : 0;
  const yOffset = minimumSketchY < padding ? padding - minimumSketchY : 0;
  const sketchAtoms = separatedSketchAtoms.map((atom) => ({
    ...atom,
    x: round(atom.x + xOffset, 2),
    y: round(atom.y + yOffset, 2),
  }));
  const maxX = sketchAtoms.length > 0 ? Math.max(...sketchAtoms.map((atom) => atom.x)) : 0;
  const maxSketchY = sketchAtoms.length > 0 ? Math.max(...sketchAtoms.map((atom) => atom.y)) : 0;
  const height = Math.max(120, round(maxSketchY + padding, 2));
  const width = Math.max(180, round(maxX + padding, 2));
  const sketchBonds: SketchBond[] = graph.bonds.map((bond) => ({
    ...bond,
    from: bond.source,
    to: bond.target,
    strokeWidth: bond.kind === "double" || bond.kind === "triple" ? 3 : 2,
    dashed: bond.kind === "aromatic",
  }));

  return {
    atoms: sketchAtoms,
    bonds: sketchBonds,
    width,
    height,
    viewBox: `0 0 ${width} ${height}`,
  };
}

/**
 * Produces a minimal deterministic 2D sketch contract suitable for direct UI
 * rendering. Coordinates are illustrative and not a validated depiction.
 */
export function createSketchGraph(source: string | MoleculeGraph): SketchGraph {
  const detailed = createDetailedSketchGraph(source);
  return {
    width: detailed.width,
    height: detailed.height,
    nodes: detailed.atoms.map((atom) => ({
      index: atom.id,
      element: atom.element,
      label: atom.label,
      x: atom.x,
      y: atom.y,
    })),
    bonds: detailed.bonds.map((bond) => ({
      from: bond.from,
      to: bond.to,
      order: bond.order,
    })),
  };
}

/**
 * Complete local analysis for a SMILES string. Every numeric descriptor is a
 * transparent heuristic and must not be used as scientific validation.
 */
export function analyzeSmiles(input: string): MoleculeAnalysis {
  const graph = buildMoleculeGraph(input);
  const formulaDetails = calculateFormula(graph);
  const descriptorCore = calculateDescriptorCore(graph, formulaDetails);
  const flags = buildFlags(graph, formulaDetails, descriptorCore);
  const descriptors: ExploratoryDescriptors = {
    ...descriptorCore,
    flags,
    label: EXPLORATORY_ESTIMATE_LABEL,
  };
  const detailedSketch = createDetailedSketchGraph(graph);
  const sketch = createSketchGraph(graph);
  const firstError = graph.diagnostics.find((diagnostic) => diagnostic.severity === "error");
  const warnings = graph.diagnostics
    .filter((diagnostic) => diagnostic.severity === "warning")
    .map((diagnostic) => diagnostic.message);

  const result: MoleculeAnalysis = {
    input,
    normalized: graph.normalized,
    valid: graph.valid,
    warnings,
    formula: formulaDetails.formula,
    molecularWeight: formulaDetails.molecularWeight,
    heavyAtoms: descriptorCore.heavyAtoms,
    heteroAtoms: descriptorCore.heteroAtoms,
    hBondDonors: descriptorCore.hBondDonors,
    hBondAcceptors: descriptorCore.hBondAcceptors,
    rotatableBonds: descriptorCore.rotatableBonds,
    ringCount: descriptorCore.ringCount,
    logP: descriptorCore.logP,
    drugLikeness: descriptorCore.drugLikeness.score ?? 0,
    drugLikenessDetails: descriptorCore.drugLikeness,
    flags,
    atoms: detailedSketch.atoms,
    bonds: detailedSketch.bonds,
    atomTokens: graph.atoms.map((atom) => ({
      index: atom.index,
      raw: atom.raw,
      element: atom.element,
      aromatic: atom.aromatic,
      bracketed: atom.bracketed,
      formalCharge: atom.formalCharge,
      explicitHydrogens: atom.explicitHydrogens,
      start: atom.start,
      end: atom.end,
      ...(atom.isotope === undefined ? {} : { isotope: atom.isotope }),
    })),
    diagnostics: graph.diagnostics,
    graph,
    formulaDetails,
    descriptors,
    sketch,
    estimateLabel: EXPLORATORY_ESTIMATE_LABEL,
    notice: EXPLORATORY_NOTICE,
  };

  if (firstError !== undefined) {
    result.error = firstError.message;
  }

  return result;
}

export const EXAMPLE_CANDIDATES: readonly ExampleCandidate[] = [
  {
    id: "ethanol",
    name: "Ethanol",
    smiles: "CCO",
    category: "Small polar example",
    description: "A compact alcohol for checking simple formula and bond handling.",
    tags: ["small", "polar", "alcohol"],
  },
  {
    id: "glycine",
    name: "Glycine",
    smiles: "NCC(=O)O",
    category: "Polar example",
    description: "A small zwitterion-capable amino-acid representation without an assigned charge state.",
    tags: ["small", "polar", "amine", "acid"],
  },
  {
    id: "benzene",
    name: "Benzene",
    smiles: "c1ccccc1",
    category: "Aromatic example",
    description: "A compact aromatic ring useful for checking ring closure and aromatic sketching.",
    tags: ["aromatic", "ring", "hydrophobic"],
  },
  {
    id: "vanillin",
    name: "Vanillin",
    smiles: "COc1cc(C=O)ccc1O",
    category: "Aromatic polar example",
    description: "An aromatic, oxygen-containing example with several functional groups.",
    tags: ["aromatic", "polar", "ring"],
  },
  {
    id: "acetylsalicylic-acid",
    name: "Acetylsalicylic acid",
    smiles: "CC(=O)Oc1ccccc1C(=O)O",
    category: "Aromatic acid example",
    description: "A moderately sized aromatic ester and acid example for local exploration.",
    tags: ["aromatic", "polar", "ring", "acid"],
  },
  {
    id: "caffeine",
    name: "Caffeine",
    smiles: "Cn1c(=O)c2c(ncn2C)n(C)c1=O",
    category: "Heterocycle example",
    description: "A fused heterocycle with multiple nitrogens and carbonyl groups.",
    tags: ["aromatic", "polar", "heterocycle"],
  },
  {
    id: "ibuprofen",
    name: "Ibuprofen",
    smiles: "CC(C)Cc1ccc(cc1)C(C)C(=O)O",
    category: "Hydrophobic acid example",
    description: "A larger alkyl-substituted aromatic acid for comparison only.",
    tags: ["aromatic", "hydrophobic", "acid", "ring"],
  },
];

function hasTag(candidate: ExampleCandidate, tag: string): boolean {
  return candidate.tags.indexOf(tag) >= 0;
}

function fallbackCandidateScore(candidate: ExampleCandidate, focus: CandidateFocus): number {
  let score = 50;
  if (focus === "small" && hasTag(candidate, "small")) {
    score += 20;
  }
  if (focus === "polar" && hasTag(candidate, "polar")) {
    score += 20;
  }
  if (focus === "aromatic" && hasTag(candidate, "aromatic")) {
    score += 20;
  }
  return score;
}

function candidateScore(
  target: MoleculeAnalysis,
  candidate: MoleculeAnalysis,
  focus: CandidateFocus,
  fallbackCandidate: ExampleCandidate,
): { score: number; reasons: string[] } {
  if (target.heavyAtoms === 0 || !target.valid) {
    return {
      score: fallbackCandidateScore(fallbackCandidate, focus),
      reasons: ["Ranked from a deterministic local example order because the input is incomplete or invalid."],
    };
  }

  let score = 100;
  const reasons: string[] = [];
  const heavyAtomDifference = Math.abs(target.heavyAtoms - candidate.heavyAtoms);
  const heteroAtomDifference = Math.abs(target.heteroAtoms - candidate.heteroAtoms);
  const ringDifference = Math.abs(target.ringCount - candidate.ringCount);

  score -= heavyAtomDifference * 4;
  score -= heteroAtomDifference * 7;
  score -= ringDifference * 6;

  if (target.logP !== null && candidate.logP !== null) {
    score -= Math.abs(target.logP - candidate.logP) * 4;
  }

  if (heavyAtomDifference <= 2) {
    reasons.push("Similar heavy-atom scale in this local heuristic.");
  }
  if (heteroAtomDifference <= 1) {
    reasons.push("Similar hetero-atom count in this local heuristic.");
  }
  if (ringDifference === 0) {
    reasons.push("Similar cycle count in this local heuristic.");
  }

  if (focus === "small") {
    score += candidate.heavyAtoms <= 12 ? 9 : -4;
  } else if (focus === "polar") {
    score += candidate.heteroAtoms >= 2 ? 9 : -4;
  } else if (focus === "aromatic") {
    score += candidate.descriptors.aromaticAtoms > 0 ? 9 : -4;
  }

  if (reasons.length === 0) {
    reasons.push("Included as a deterministic local comparison example.");
  }

  return { score: clamp(Math.round(score), 1, 100), reasons };
}

/**
 * Returns a stable, local-only list of examples. Ranking compares only the
 * exploratory descriptors in this file; it is not a similarity search or a
 * scientific recommendation engine.
 */
export function rankExampleCandidates(
  input: string | MoleculeAnalysis,
  options: CandidateRankingOptions = {},
): RankedExampleCandidate[] {
  const target = typeof input === "string" ? analyzeSmiles(input) : input;
  const focus = options.focus ?? "balanced";
  const desiredLimit = options.limit === undefined ? 5 : Math.floor(options.limit);
  const limit = clamp(Number.isFinite(desiredLimit) ? desiredLimit : 5, 1, EXAMPLE_CANDIDATES.length);

  const ranked = EXAMPLE_CANDIDATES.map((candidate) => {
    const analysis = analyzeSmiles(candidate.smiles);
    const scored = candidateScore(target, analysis, focus, candidate);
    return {
      id: candidate.id,
      name: candidate.name,
      smiles: candidate.smiles,
      similarity: scored.score,
      designScore: analysis.drugLikeness,
      note: `${scored.reasons.join(" ")} ${EXPLORATORY_NOTICE}`,
    };
  });

  ranked.sort((first, second) => {
    if (second.similarity !== first.similarity) {
      return second.similarity - first.similarity;
    }
    return first.id < second.id ? -1 : first.id > second.id ? 1 : 0;
  });

  return ranked.slice(0, limit).map((candidate, index) => ({
    rank: index + 1,
    name: candidate.name,
    smiles: candidate.smiles,
    similarity: candidate.similarity,
    designScore: candidate.designScore,
    note: candidate.note,
  }));
}
