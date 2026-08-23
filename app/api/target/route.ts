const RCSB_CORE_API = "https://data.rcsb.org/rest/v1/core";
const ENTRY_CACHE_SECONDS = 60 * 60 * 24;
const ENTRY_TIMEOUT_MS = 3_000;
const OPTIONAL_METADATA_TIMEOUT_MS = 2_500;

const BUNDLED_DEMO_ENTRIES = {
  "1CRN": {
    pdbId: "1CRN",
    title: "Crambin",
    method: "X-RAY DIFFRACTION",
    resolutionAngstroms: 1.5,
    depositionDate: "1980-04-30",
    citation: {
      title: "Structure of the hydrophobic protein crambin determined directly from the anomalous scattering of sulfur",
      journal: "Nature",
      year: 1981,
      doi: null,
      pubmedId: null,
      authors: ["W. A. Hendrickson", "J. L. Smith", "R. P. Phizackerley"],
    },
    organism: "Crambe hispanica subsp. abyssinica",
    sourceUrl: "https://www.rcsb.org/structure/1CRN",
    retrievalNote:
      "Bundled demo metadata is shown because the public RCSB PDB service could not be reached from this local machine. It is not a live lookup.",
  },
  "1IEP": {
    pdbId: "1IEP",
    title: "Crystal structure of the c-Abl kinase domain in complex with STI-571 (imatinib)",
    method: "X-RAY DIFFRACTION",
    resolutionAngstroms: 2.1,
    depositionDate: "2001-04-10",
    citation: {
      title: "Crystal structures of the kinase domain of c-Abl in complex with the small molecule inhibitors PD173955 and imatinib (STI-571)",
      journal: "Cancer Research",
      year: 2002,
      doi: null,
      pubmedId: 12154025,
      authors: ["B. Nagar", "W. Bornmann", "T. Schindler", "J. Kuriyan"],
    },
    organism: "Mus musculus",
    sourceUrl: "https://www.rcsb.org/structure/1IEP",
    retrievalNote:
      "Bundled demo metadata is shown because the public RCSB PDB service could not be reached from this local machine. It is not a live lookup.",
  },
} as const;


type JsonRecord = Record<string, unknown>;

type UpstreamResult =
  | { kind: "ok"; data: JsonRecord }
  | { kind: "not-found" }
  | { kind: "timeout" }
  | { kind: "unavailable" };

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function recordAt(value: unknown): JsonRecord | null {
  return isRecord(value) ? value : null;
}

function cleanText(value: unknown, maxLength = 500): string | null {
  if (typeof value !== "string") {
    return null;
  }

  const normalized = value
    .replace(/[\u0000-\u001F\u007F]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  return normalized ? normalized.slice(0, maxLength) : null;
}

function cleanTextList(value: unknown, maxItems = 8, maxLength = 160): string[] {
  if (!Array.isArray(value)) {
    return [];
  }

  const values = value
    .map((item) => cleanText(item, maxLength))
    .filter((item): item is string => item !== null);

  return [...new Set(values)].slice(0, maxItems);
}

function finiteNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function finiteNumberList(value: unknown): number[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value
    .map(finiteNumber)
    .filter((item): item is number => item !== null && item > 0);
}

function cleanDate(value: unknown): string | null {
  if (typeof value !== "string") {
    return null;
  }

  const match = value.match(/^(\d{4}-\d{2}-\d{2})(?:T.*)?$/);
  if (!match) {
    return null;
  }

  const date = new Date(`${match[1]}T00:00:00.000Z`);
  return Number.isNaN(date.valueOf()) || !date.toISOString().startsWith(match[1])
    ? null
    : match[1];
}

function primaryCitation(entry: JsonRecord): JsonRecord | null {
  const direct = recordAt(entry.rcsb_primary_citation);
  if (direct) {
    return direct;
  }

  if (!Array.isArray(entry.citation)) {
    return null;
  }

  return (
    entry.citation.find(
      (item): item is JsonRecord =>
        isRecord(item) && item.rcsb_is_primary === "Y",
    ) ?? null
  );
}

function getMethod(entry: JsonRecord): string | null {
  if (Array.isArray(entry.exptl)) {
    const methods = entry.exptl
      .map((experiment) => recordAt(experiment))
      .map((experiment) => cleanText(experiment?.method, 200))
      .filter((method): method is string => method !== null);

    if (methods.length > 0) {
      return [...new Set(methods)].join("; ");
    }
  }

  return cleanText(recordAt(entry.rcsb_entry_info)?.experimental_method, 200);
}

function getResolution(entry: JsonRecord): number | null {
  const resolutions = finiteNumberList(
    recordAt(entry.rcsb_entry_info)?.resolution_combined,
  );

  if (resolutions.length === 0) {
    return null;
  }

  return Math.round(Math.min(...resolutions) * 1_000) / 1_000;
}

async function fetchRcsbObject(
  url: string,
  timeoutMs: number,
): Promise<UpstreamResult> {
  const controller = new AbortController();
  let didTimeout = false;
  const timeout = setTimeout(() => {
    didTimeout = true;
    controller.abort();
  }, timeoutMs);

  try {
    const response = await fetch(url, {
      headers: { Accept: "application/json" },
      signal: controller.signal,
      cache: "force-cache",
      next: { revalidate: ENTRY_CACHE_SECONDS },
    });

    if (response.status === 404) {
      return { kind: "not-found" };
    }

    if (!response.ok) {
      return { kind: "unavailable" };
    }

    const payload: unknown = await response.json();
    return isRecord(payload)
      ? { kind: "ok", data: payload }
      : { kind: "unavailable" };
  } catch {
    return didTimeout ? { kind: "timeout" } : { kind: "unavailable" };
  } finally {
    clearTimeout(timeout);
  }
}

async function getOrganism(pdbId: string, entry: JsonRecord): Promise<string | null> {
  const identifiers = recordAt(entry.rcsb_entry_container_identifiers);
  const entityId = cleanTextList(identifiers?.polymer_entity_ids, 1, 64)[0];

  // The entry response does not always include organism names. A first polymer
  // entity is a cheap, best-effort lookup; a failure must not hide valid entry data.
  if (!entityId || !/^[A-Za-z0-9_-]{1,64}$/.test(entityId)) {
    return null;
  }

  const result = await fetchRcsbObject(
    `${RCSB_CORE_API}/polymer_entity/${pdbId}/${encodeURIComponent(entityId)}`,
    OPTIONAL_METADATA_TIMEOUT_MS,
  );

  if (result.kind !== "ok") {
    return null;
  }

  const sourceOrganisms = result.data.rcsb_entity_source_organism;
  if (!Array.isArray(sourceOrganisms)) {
    return null;
  }

  const organisms = sourceOrganisms
    .map((source) => recordAt(source))
    .map(
      (source) =>
        cleanText(source?.scientific_name, 180) ??
        cleanText(source?.ncbi_scientific_name, 180),
    )
    .filter((organism): organism is string => organism !== null);

  return [...new Set(organisms)].slice(0, 3).join("; ") || null;
}

function json(body: unknown, status = 200, cacheControl = "public, max-age=300, s-maxage=86400, stale-while-revalidate=86400") {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": cacheControl },
  });
}

export async function GET(request: Request) {
  const rawPdbId = new URL(request.url).searchParams.get("pdbId") ?? "";

  if (!/^[A-Za-z0-9]{4}$/.test(rawPdbId)) {
    return json(
      {
        error: "pdbId must be exactly four alphanumeric characters.",
        code: "INVALID_PDB_ID",
      },
      400,
      "no-store",
    );
  }

  const pdbId = rawPdbId.toUpperCase();
  const entryResult = await fetchRcsbObject(
    `${RCSB_CORE_API}/entry/${pdbId}`,
    ENTRY_TIMEOUT_MS,
  );

  if (entryResult.kind === "not-found") {
    return json(
      {
        error: "No public RCSB PDB entry was found for that identifier.",
        code: "PDB_ENTRY_NOT_FOUND",
      },
      404,
      "no-store",
    );
  }

  // Keep the completely local demo usable when the user's network or DNS is
  // unavailable, without presenting it as a successful live RCSB lookup.
  const bundledDemo = BUNDLED_DEMO_ENTRIES[pdbId as keyof typeof BUNDLED_DEMO_ENTRIES];
  if ((entryResult.kind === "timeout" || entryResult.kind === "unavailable") && bundledDemo) {
    return json(bundledDemo, 200, "no-store");
  }

  if (entryResult.kind === "timeout") {
    return json(
      {
        error: "The RCSB PDB service took too long to respond. Please try again.",
        code: "RCSB_TIMEOUT",
      },
      504,
      "no-store",
    );
  }

  if (entryResult.kind !== "ok") {
    return json(
      {
        error: "RCSB PDB metadata is temporarily unavailable. Please try again.",
        code: "RCSB_UNAVAILABLE",
      },
      502,
      "no-store",
    );
  }

  const entry = entryResult.data;
  const accession = recordAt(entry.rcsb_accession_info);
  const citationData = primaryCitation(entry);
  const citation = citationData
    ? {
        title: cleanText(citationData.title),
        journal:
          cleanText(citationData.rcsb_journal_abbrev, 200) ??
          cleanText(citationData.journal_abbrev, 200),
        year: finiteNumber(citationData.year),
        doi: cleanText(citationData.pdbx_database_id_DOI, 256),
        pubmedId: finiteNumber(citationData.pdbx_database_id_PubMed),
        authors: cleanTextList(citationData.rcsb_authors),
      }
    : null;

  const hasCitation =
    citation !== null &&
    (citation.title !== null ||
      citation.journal !== null ||
      citation.year !== null ||
      citation.doi !== null ||
      citation.pubmedId !== null ||
      citation.authors.length > 0);

  const organism = await getOrganism(pdbId, entry);

  return json({
    pdbId,
    title: cleanText(recordAt(entry.struct)?.title),
    method: getMethod(entry),
    resolutionAngstroms: getResolution(entry),
    depositionDate: cleanDate(accession?.deposit_date),
    citation: hasCitation ? citation : null,
    organism,
    sourceUrl: `https://www.rcsb.org/structure/${pdbId}`,
    retrievalNote: null,
  });
}
