'use client'

import { useEffect, useMemo, useState } from 'react'
import {
  diffProteinSnapshots,
  getProteinVersion,
  shortVersionId,
  type ProteinRepository,
  type ProteinSnapshot,
} from '@/lib/protein-versioning'

type ProteinHistoryDrawerProps = {
  open: boolean
  repository: ProteinRepository
  currentSnapshot: ProteinSnapshot
  onClose: () => void
  onCommit: (message: string) => void
  onCheckout: (versionId: string) => void
  onRevert: (versionId: string) => void
  onCreateBranch: (name: string, fromVersionId: string) => void
  onSwitchBranch: (branch: string) => void
  onTag: (versionId: string, tag: string) => void
  onExport: () => void
}

function formatTimestamp(value: string) {
  const date = new Date(value)
  if (Number.isNaN(date.valueOf())) return value
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date)
}

export function ProteinHistoryDrawer({
  open,
  repository,
  currentSnapshot,
  onClose,
  onCommit,
  onCheckout,
  onRevert,
  onCreateBranch,
  onSwitchBranch,
  onTag,
  onExport,
}: ProteinHistoryDrawerProps) {
  const [selectedVersionId, setSelectedVersionId] = useState(repository.checkedOutVersionId)
  const [commitMessage, setCommitMessage] = useState('')
  const [branchName, setBranchName] = useState('')
  const [tagName, setTagName] = useState('')

  useEffect(() => {
    if (!open) return
    setSelectedVersionId(repository.checkedOutVersionId)
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [onClose, open, repository.checkedOutVersionId])

  const versions = useMemo(
    () => [...repository.versions].sort((left, right) => right.createdAt.localeCompare(left.createdAt)),
    [repository.versions],
  )
  const selectedVersion = getProteinVersion(repository, selectedVersionId) ?? versions[0] ?? null
  const changes = selectedVersion ? diffProteinSnapshots(selectedVersion.snapshot, currentSnapshot) : []
  const selectedIsCheckedOut = selectedVersion?.id === repository.checkedOutVersionId

  if (!open) return null

  const commit = () => {
    onCommit(commitMessage)
    setCommitMessage('')
  }

  const createBranch = () => {
    if (!branchName.trim() || !selectedVersion) return
    onCreateBranch(branchName, selectedVersion.id)
    setBranchName('')
  }

  const addTag = () => {
    if (!tagName.trim() || !selectedVersion) return
    onTag(selectedVersion.id, tagName)
    setTagName('')
  }

  return (
    <div className="history-backdrop" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose()
    }}>
      <aside aria-label="Protein version history" aria-modal="true" className="history-drawer" role="dialog">
        <header className="history-header">
          <div className="history-title">
            <div><p>Version control</p><h2>Protein history</h2></div>
          </div>
          <button aria-label="Close protein history" onClick={onClose} type="button">Close</button>
        </header>

        <details className="history-controls">
          <summary><span>Repository</span><strong>{repository.activeBranch}@{shortVersionId(repository.branches[repository.activeBranch] ?? '')}</strong></summary>
          <div>
            <section className="history-repo-summary">
              <div>
                <span className="history-eyebrow">Local repository</span>
                <strong>{repository.name}</strong>
                <small>Immutable coordinate-state snapshots · browser local</small>
              </div>
              <button className="history-export" onClick={onExport} type="button">Export JSON</button>
            </section>

            <div className="history-branch-row">
              <label htmlFor="history-branch-select">Active branch</label>
              <select id="history-branch-select" onChange={(event) => onSwitchBranch(event.target.value)} value={repository.activeBranch}>
                {Object.keys(repository.branches).sort().map((branch) => <option key={branch} value={branch}>{branch}</option>)}
              </select>
              <code>{shortVersionId(repository.branches[repository.activeBranch] ?? '')}</code>
            </div>

            <section className="history-commit-panel">
              <div className="history-section-label">Commit current protein state</div>
              <div className="history-input-row">
                <input
                  aria-label="Protein snapshot commit message"
                  onChange={(event) => setCommitMessage(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' && commitMessage.trim()) commit()
                  }}
                  placeholder="Describe the structural change…"
                  value={commitMessage}
                />
                <button disabled={!commitMessage.trim()} onClick={commit} type="button">Commit</button>
              </div>
            </section>
          </div>
        </details>

        <div className="history-content">
          <section className="history-timeline" aria-label="Protein commit timeline">
            <div className="history-section-label">Timeline · {versions.length} snapshots</div>
            <div className="history-entries">
              {versions.map((version, index) => {
                const isSelected = selectedVersion?.id === version.id
                const isCheckedOut = repository.checkedOutVersionId === version.id
                const branches = Object.entries(repository.branches).filter(([, head]) => head === version.id).map(([name]) => name)
                return (
                  <article className={`history-entry ${isSelected ? 'is-selected' : ''}`} key={version.id}>
                    <div className="history-graph" aria-hidden="true"><i />{index < versions.length - 1 ? <span /> : null}</div>
                    <button aria-current={isCheckedOut ? 'true' : undefined} className="history-entry-card" onClick={() => setSelectedVersionId(version.id)} type="button">
                      <div className="history-entry-top">
                        <code>{shortVersionId(version.id)}</code>
                        <time dateTime={version.createdAt}>{formatTimestamp(version.createdAt)}</time>
                      </div>
                      <strong>{version.message}</strong>
                      <p>{version.author}</p>
                      <div className="history-badges">
                        {isCheckedOut ? <span className="is-head">viewing</span> : null}
                        {branches.map((branch) => <span key={branch}>{branch}</span>)}
                        {version.tags.map((tag) => <span key={tag}>{tag}</span>)}
                      </div>
                    </button>
                  </article>
                )
              })}
            </div>
          </section>

          {selectedVersion ? (
            <section className="history-inspector" aria-label="Selected version details">
              <div className="history-inspector-head">
                <div><span>Selected snapshot</span><strong>{shortVersionId(selectedVersion.id)}</strong></div>
                <button disabled={selectedIsCheckedOut} onClick={() => onCheckout(selectedVersion.id)} type="button">{selectedIsCheckedOut ? 'Viewing' : 'View scene'}</button>
              </div>
              <dl className="history-snapshot-grid">
                <div><dt>PDB</dt><dd>{selectedVersion.snapshot.pdbId}</dd></div>
                <div><dt>Scene</dt><dd>{selectedVersion.snapshot.sceneMode}</dd></div>
                <div><dt>Chain</dt><dd>{selectedVersion.snapshot.chainId ?? 'All'}</dd></div>
                <div><dt>Ligand</dt><dd>{selectedVersion.snapshot.ligandId ?? 'None'}</dd></div>
                <div><dt>Site radius</dt><dd>{selectedVersion.snapshot.siteRadiusAngstroms ? `${selectedVersion.snapshot.siteRadiusAngstroms} Å` : 'None'}</dd></div>
                <div><dt>Parent</dt><dd>{selectedVersion.parentId ? shortVersionId(selectedVersion.parentId) : 'Root'}</dd></div>
                <div><dt>Atoms</dt><dd>{selectedVersion.snapshot.atomCount?.toLocaleString() ?? 'Unknown'}</dd></div>
                <div><dt>Waters</dt><dd>{selectedVersion.snapshot.waterCount ?? 'Unknown'}</dd></div>
                <div><dt>Coordinate edits</dt><dd>{selectedVersion.snapshot.editOperations?.length ?? 0}</dd></div>
              </dl>
              <details className="history-provenance">
                <summary>Provenance & comparison</summary>
                <div>
                  {selectedVersion.snapshot.editOperations?.length ? <div className="history-coordinate-edits"><span>Materialized PDB operations</span>{selectedVersion.snapshot.editOperations.map((operation, index) => <code key={`${operation}-${index}`}>{index + 1}. {operation}</code>)}</div> : null}
                  <div className="history-hash"><span>Coordinate SHA-256</span><code>{selectedVersion.snapshot.coordinateSha256}</code></div>
                  <div className="history-diff">
                    <div className="history-section-label">Compared with working state</div>
                    {changes.length ? changes.map((change) => <div key={change.field}><strong>{change.field}</strong><span><del>{change.before}</del><ins>{change.after}</ins></span></div>) : <p>Working state matches this snapshot.</p>}
                  </div>
                </div>
              </details>

              <details className="history-more-actions">
                <summary>Version actions</summary>
                <div>
                  <div className="history-input-row is-secondary"><input aria-label="New branch name" onChange={(event) => setBranchName(event.target.value)} placeholder="new-branch" value={branchName} /><button disabled={!branchName.trim()} onClick={createBranch} type="button">Branch</button></div>
                  <div className="history-input-row is-secondary"><input aria-label="Version tag" onChange={(event) => setTagName(event.target.value)} placeholder="v1.1-reviewed" value={tagName} /><button disabled={!tagName.trim()} onClick={addTag} type="button">Tag</button></div>
                  <button className="history-revert" onClick={() => onRevert(selectedVersion.id)} type="button">Revert as a new commit</button>
                </div>
              </details>
            </section>
          ) : null}
        </div>
      </aside>
    </div>
  )
}
