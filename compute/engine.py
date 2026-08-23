#!/usr/bin/env python3
"""Bounded local molecular-compute entry point for MoleculePilot.

The Next.js API invokes this script with validated JSON. Every run writes to a
fresh job directory, returns machine-readable provenance, and never mutates the
bundled source structure.
"""

from __future__ import annotations

import argparse
import hashlib
import importlib.metadata
import json
import math
import os
from pathlib import Path
import re
import subprocess
import sys
import time
from typing import Any


def emit(payload: dict[str, Any]) -> None:
    print(json.dumps(payload, separators=(",", ":"), allow_nan=False))


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def artifact(path: Path, kind: str) -> dict[str, Any]:
    return {
        "name": path.name,
        "kind": kind,
        "bytes": path.stat().st_size,
        "sha256": sha256(path),
    }


def package_versions() -> dict[str, str]:
    packages = {
        "RDKit": "rdkit",
        "OpenMM": "openmm",
        "PDBFixer": "pdbfixer",
        "AutoDock Vina": "vina",
        "Meeko": "meeko",
        "MDAnalysis": "MDAnalysis",
        "ProLIF": "prolif",
        "Open Babel": "openbabel",
        "Biopython": "biopython",
    }
    versions: dict[str, str] = {}
    for label, distribution in packages.items():
        try:
            versions[label] = importlib.metadata.version(distribution)
        except importlib.metadata.PackageNotFoundError:
            versions[label] = "unavailable"
    if versions.get("Open Babel") == "unavailable":
        try:
            text = subprocess.check_output([str(Path(sys.executable).parent / "obabel"), "-V"], text=True, stderr=subprocess.STDOUT, timeout=5)
            match = re.search(r"\b(\d+\.\d+\.\d+)\b", text)
            versions["Open Babel"] = match.group(1) if match else text.strip()
        except Exception:
            pass
    return versions


def count_pdb(path: Path) -> dict[str, int]:
    atoms = hydrogens = waters = 0
    with path.open(errors="replace") as handle:
        for line in handle:
            if not (line.startswith("ATOM  ") or line.startswith("HETATM")):
                continue
            atoms += 1
            element = (line[76:78].strip() or line[12:16].strip()[:1]).upper()
            residue = line[17:20].strip().upper()
            hydrogens += element == "H"
            waters += residue in {"HOH", "WAT", "DOD"}
    return {"atoms": atoms, "hydrogens": hydrogens, "waters": waters}


def ligand_center(path: Path, name: str = "STI", chain: str = "A", residue: int = 201) -> list[float]:
    points: list[tuple[float, float, float]] = []
    with path.open(errors="replace") as handle:
        for line in handle:
            if not line.startswith("HETATM"):
                continue
            if line[17:20].strip().upper() != name or (line[21:22].strip() or "_") != chain:
                continue
            try:
                if int(line[22:26]) != residue:
                    continue
                points.append((float(line[30:38]), float(line[38:46]), float(line[46:54])))
            except ValueError:
                continue
    if not points:
        raise ValueError(f"Selected ligand {name} {chain}:{residue} was not found in the coordinate file.")
    return [round(sum(point[i] for point in points) / len(points), 3) for i in range(3)]


def prepare_protein(input_pdb: Path, job_dir: Path, params: dict[str, Any]) -> dict[str, Any]:
    from pdbfixer import PDBFixer
    from openmm.app import PDBFile

    ph = float(params.get("ph", 7.4))
    keep_water = bool(params.get("keepWater", False))
    rebuild_missing_residues = bool(params.get("rebuildMissingResidues", False))
    fixer = PDBFixer(filename=str(input_pdb))
    fixer.findMissingResidues()
    missing_residue_count = sum(len(value) for value in fixer.missingResidues.values())
    if not rebuild_missing_residues:
        fixer.missingResidues = {}
    fixer.findNonstandardResidues()
    nonstandard_count = len(fixer.nonstandardResidues)
    fixer.replaceNonstandardResidues()
    fixer.removeHeterogens(keep_water)
    fixer.findMissingAtoms()
    missing_atom_count = sum(len(value) for value in fixer.missingAtoms.values()) + sum(len(value) for value in fixer.missingTerminals.values())
    fixer.addMissingAtoms()
    fixer.addMissingHydrogens(ph)
    output = job_dir / "prepared-protein.pdb"
    with output.open("w") as handle:
        PDBFile.writeFile(fixer.topology, fixer.positions, handle, keepIds=True)
    return {
        "summary": f"Prepared the protein at pH {ph:g}; added missing heavy atoms and explicit hydrogens, and {'kept' if keep_water else 'removed'} deposited waters.",
        "metrics": {
            "pH": ph,
            "missingResiduesReported": missing_residue_count,
            "missingResiduesRebuilt": missing_residue_count if rebuild_missing_residues else 0,
            "missingHeavyAtomsAdded": missing_atom_count,
            "nonstandardResiduesReplaced": nonstandard_count,
            **count_pdb(output),
        },
        "artifacts": [artifact(output, "prepared_protein_pdb")],
        "primaryPdb": output.name,
        "warnings": ["Protein preparation is a reproducible model-building operation; protonation and rebuilt atoms still require scientific review."],
    }


def build_ligand(smiles: str, job_dir: Path) -> tuple[Path, Path, dict[str, Any]]:
    from rdkit import Chem
    from rdkit.Chem import AllChem, Crippen, Descriptors, Lipinski

    molecule = Chem.MolFromSmiles(smiles)
    if molecule is None:
        raise ValueError("RDKit could not parse the current SMILES string.")
    molecule = Chem.AddHs(molecule)
    embed = AllChem.ETKDGv3()
    embed.randomSeed = 0xC0FFEE
    embed.useSmallRingTorsions = True
    if AllChem.EmbedMolecule(molecule, embed) != 0:
        raise ValueError("RDKit could not generate a 3D conformer for this ligand.")
    force_field = "MMFF94"
    if AllChem.MMFFHasAllMoleculeParams(molecule):
        result = AllChem.MMFFOptimizeMolecule(molecule, maxIters=1000)
        props = AllChem.MMFFGetMoleculeProperties(molecule)
        ff = AllChem.MMFFGetMoleculeForceField(molecule, props)
    else:
        force_field = "UFF"
        result = AllChem.UFFOptimizeMolecule(molecule, maxIters=1000)
        ff = AllChem.UFFGetMoleculeForceField(molecule)
    energy = float(ff.CalcEnergy()) if ff else None
    molecule.SetProp("_Name", "MoleculePilot ligand")
    molecule.SetProp("SOURCE_SMILES", Chem.MolToSmiles(Chem.RemoveHs(molecule)))
    sdf = job_dir / "prepared-ligand.sdf"
    writer = Chem.SDWriter(str(sdf))
    writer.write(molecule)
    writer.close()
    pdb = job_dir / "prepared-ligand.pdb"
    Chem.MolToPDBFile(molecule, str(pdb))
    metrics = {
        "formula": Descriptors.MolWt(molecule) and Chem.rdMolDescriptors.CalcMolFormula(molecule),
        "molecularWeight": round(Descriptors.MolWt(molecule), 3),
        "cLogP": round(Crippen.MolLogP(molecule), 3),
        "hBondDonors": Lipinski.NumHDonors(molecule),
        "hBondAcceptors": Lipinski.NumHAcceptors(molecule),
        "rotatableBonds": Lipinski.NumRotatableBonds(molecule),
        "atoms": molecule.GetNumAtoms(),
        "forceField": force_field,
        "optimizationConverged": result == 0,
        "conformerEnergyKcalMol": round(energy, 4) if energy is not None and math.isfinite(energy) else None,
    }
    return sdf, pdb, metrics


def prepare_ligand(smiles: str, job_dir: Path) -> dict[str, Any]:
    sdf, pdb, metrics = build_ligand(smiles, job_dir)
    return {
        "summary": f"Generated an explicit-hydrogen 3D conformer with RDKit ETKDGv3 and optimized it with {metrics['forceField']}.",
        "metrics": metrics,
        "artifacts": [artifact(sdf, "ligand_sdf"), artifact(pdb, "ligand_pdb")],
        "primaryPdb": pdb.name,
        "warnings": ["This is one locally optimized conformer, not an experimentally observed pose or a complete protonation/tautomer ensemble."],
    }


def run_checked(command: list[str], cwd: Path, timeout: int = 180) -> str:
    result = subprocess.run(command, cwd=cwd, text=True, capture_output=True, timeout=timeout, check=False)
    if result.returncode != 0:
        detail = (result.stderr or result.stdout).strip().splitlines()[-6:]
        raise RuntimeError("External engine failed: " + " ".join(detail))
    return (result.stdout + "\n" + result.stderr).strip()


def combine_receptor_pose(receptor: Path, pose: Path, output: Path) -> None:
    receptor_lines = receptor.read_text(errors="replace").splitlines()
    receptor_atoms = [line for line in receptor_lines if line.startswith(("ATOM  ", "HETATM"))]
    max_serial = max((int(line[6:11]) for line in receptor_atoms if line[6:11].strip().isdigit()), default=0)
    pose_lines: list[str] = []
    for line in pose.read_text(errors="replace").splitlines():
        if not line.startswith(("ATOM  ", "HETATM")):
            continue
        max_serial += 1
        pose_lines.append(f"HETATM{max_serial:5d}{line[11:17]}LIG Z   1{line[26:]}")
    kept_header = [line for line in receptor_lines if not line.startswith(("END", "CONECT", "MASTER"))]
    output.write_text("\n".join([*kept_header, *pose_lines, "END", ""]) )


def docking_interactions(receptor: Path, poses_sdf: Path, output: Path) -> list[dict[str, str]]:
    import warnings
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        from rdkit import Chem
        import prolif as plf
    protein = Chem.MolFromPDBFile(str(receptor), removeHs=False, sanitize=False)
    ligand = next((molecule for molecule in Chem.SDMolSupplier(str(poses_sdf), removeHs=False) if molecule is not None), None)
    if protein is None or ligand is None:
        return []
    fingerprint = plf.Fingerprint()
    fingerprint.run_from_iterable([plf.Molecule.from_rdkit(ligand)], plf.Molecule.from_rdkit(protein), n_jobs=1, progress=False)
    frame = fingerprint.to_dataframe()
    records: list[dict[str, str]] = []
    if not frame.empty:
        for key, active in frame.iloc[0].items():
            if active and isinstance(key, tuple) and len(key) == 3:
                records.append({"ligand": str(key[0]), "proteinResidue": str(key[1]), "interaction": str(key[2])})
    output.write_text(json.dumps(records, indent=2))
    return records


def dock(input_pdb: Path, smiles: str, job_dir: Path, params: dict[str, Any]) -> dict[str, Any]:
    from vina import Vina

    exhaustiveness = max(1, min(32, int(params.get("exhaustiveness", 8))))
    poses = max(1, min(20, int(params.get("poses", 9))))
    box_size = max(12.0, min(40.0, float(params.get("boxSize", 24.0))))
    center = params.get("center")
    if not (isinstance(center, list) and len(center) == 3 and all(isinstance(value, (int, float)) for value in center)):
        center = ligand_center(input_pdb)

    receptor_pdb = job_dir / "docking-receptor.pdb"
    receptor_lines = []
    for line in input_pdb.read_text(errors="replace").splitlines():
        if not line.startswith("ATOM  ") or (line[21:22].strip() or "_") != "A":
            continue
        element = (line[76:78].strip() or line[12:16].strip()[:1]).upper()
        if element != "H":
            receptor_lines.append(line)
    if not receptor_lines:
        raise ValueError("Docking requires protein ATOM records in chain A.")
    receptor_pdb.write_text("\n".join([*receptor_lines, "END", ""]))

    ligand_sdf, _, ligand_metrics = build_ligand(smiles, job_dir)
    bin_dir = Path(sys.executable).parent
    receptor_base = job_dir / "receptor"
    receptor_pdbqt = job_dir / "receptor.pdbqt"
    preparation_log = run_checked([
        str(bin_dir / "mk_prepare_receptor.py"), "--read_pdb", str(receptor_pdb),
        "-o", str(receptor_base), "-p", str(receptor_pdbqt), "--allow_bad_res",
        "--box_center", *[str(value) for value in center], "--box_size", str(box_size), str(box_size), str(box_size),
    ], job_dir)
    ligand_pdbqt = job_dir / "ligand.pdbqt"
    preparation_log += "\n" + run_checked([str(bin_dir / "mk_prepare_ligand.py"), "-i", str(ligand_sdf), "-o", str(ligand_pdbqt)], job_dir)

    engine = Vina(sf_name="vina", cpu=0, seed=20260822, verbosity=0)
    engine.set_receptor(str(receptor_pdbqt))
    engine.set_ligand_from_file(str(ligand_pdbqt))
    engine.compute_vina_maps(center=center, box_size=[box_size, box_size, box_size])
    started = time.time()
    engine.dock(exhaustiveness=exhaustiveness, n_poses=poses)
    dock_seconds = time.time() - started
    output_pdbqt = job_dir / "docked-poses.pdbqt"
    engine.write_poses(str(output_pdbqt), n_poses=poses, overwrite=True)
    energies = engine.energies(n_poses=poses).tolist()
    output_sdf = job_dir / "docked-poses.sdf"
    run_checked([str(bin_dir / "obabel"), "-ipdbqt", str(output_pdbqt), "-osdf", "-O", str(output_sdf)], job_dir)
    best_pdb = job_dir / "docked-best-pose.pdb"
    run_checked([str(bin_dir / "obabel"), "-ipdbqt", str(output_pdbqt), "-opdb", "-O", str(best_pdb), "-f", "1", "-l", "1"], job_dir)
    complex_pdb = job_dir / "docked-complex.pdb"
    combine_receptor_pose(receptor_pdb, best_pdb, complex_pdb)
    interaction_json = job_dir / "pose-interactions.json"
    interactions = docking_interactions(receptor_pdb, output_sdf, interaction_json)
    scores = [round(float(row[0]), 3) for row in energies]
    return {
        "summary": f"AutoDock Vina generated {len(scores)} poses in {dock_seconds:.1f} s; the best Vina score was {min(scores):.3f} kcal/mol.",
        "metrics": {
            "engine": "AutoDock Vina",
            "scoringFunction": "vina",
            "seed": 20260822,
            "exhaustiveness": exhaustiveness,
            "poses": len(scores),
            "boxCenterAngstroms": center,
            "boxSizeAngstroms": [box_size, box_size, box_size],
            "scoresKcalMol": scores,
            "runtimeSeconds": round(dock_seconds, 3),
            "interactionFingerprint": interactions,
            "interactionCount": len(interactions),
            "ligand": ligand_metrics,
        },
        "artifacts": [
            artifact(receptor_pdb, "prepared_receptor_pdb"), artifact(receptor_pdbqt, "receptor_pdbqt"),
            artifact(ligand_pdbqt, "ligand_pdbqt"), artifact(output_pdbqt, "docking_poses_pdbqt"),
            artifact(output_sdf, "docking_poses_sdf"), artifact(best_pdb, "best_pose_pdb"), artifact(complex_pdb, "docked_complex_pdb"), artifact(interaction_json, "prolif_interactions_json"),
        ],
        "primaryPdb": complex_pdb.name,
        "engineLogTail": preparation_log.splitlines()[-8:],
        "warnings": ["Vina scores are docking-function outputs, not measured binding affinities. Inspect poses, preparation choices, protonation, and controls before interpretation."],
    }


def molecular_dynamics(input_pdb: Path, job_dir: Path, params: dict[str, Any]) -> dict[str, Any]:
    from pdbfixer import PDBFixer
    from openmm import LangevinMiddleIntegrator, Platform
    from openmm.app import DCDReporter, ForceField, HBonds, NoCutoff, PDBFile, Simulation, StateDataReporter
    from openmm.unit import kelvin, kilojoule_per_mole, picosecond, picoseconds

    steps = max(100, min(100_000, int(params.get("steps", 2_500))))
    temperature = max(250.0, min(400.0, float(params.get("temperature", 300.0))))
    report_interval = max(10, min(steps, int(params.get("reportInterval", max(10, steps // 50)))))
    fixer = PDBFixer(filename=str(input_pdb))
    fixer.removeHeterogens(False)
    fixer.findMissingResidues()
    fixer.missingResidues = {}
    fixer.findMissingAtoms()
    fixer.addMissingAtoms()
    fixer.addMissingHydrogens(7.4)
    prepared = job_dir / "md-prepared-protein.pdb"
    with prepared.open("w") as handle:
        PDBFile.writeFile(fixer.topology, fixer.positions, handle, keepIds=True)

    forcefield = ForceField("amber14-all.xml", "implicit/obc2.xml")
    system = forcefield.createSystem(fixer.topology, nonbondedMethod=NoCutoff, constraints=HBonds)
    integrator = LangevinMiddleIntegrator(temperature * kelvin, 1 / picosecond, 0.002 * picoseconds)
    available = [Platform.getPlatform(i).getName() for i in range(Platform.getNumPlatforms())]
    platform_name = "OpenCL" if "OpenCL" in available else "CPU" if "CPU" in available else "Reference"
    platform = Platform.getPlatformByName(platform_name)
    simulation = Simulation(fixer.topology, system, integrator, platform)
    simulation.context.setPositions(fixer.positions)
    simulation.minimizeEnergy(maxIterations=500)
    trajectory = job_dir / "trajectory.dcd"
    state_log = job_dir / "state.csv"
    simulation.reporters.append(DCDReporter(str(trajectory), report_interval))
    with state_log.open("w") as log_handle:
        simulation.reporters.append(StateDataReporter(log_handle, report_interval, step=True, time=True, potentialEnergy=True, temperature=True, speed=True, separator=","))
        started = time.time()
        simulation.step(steps)
        elapsed = time.time() - started
    state = simulation.context.getState(getPositions=True, getEnergy=True)
    final_pdb = job_dir / "md-final-frame.pdb"
    with final_pdb.open("w") as handle:
        PDBFile.writeFile(simulation.topology, state.getPositions(), handle, keepIds=True)

    analysis = analyze_trajectory(prepared, trajectory)
    return {
        "summary": f"OpenMM completed {steps:,} implicit-solvent Langevin steps at {temperature:g} K on {platform_name} in {elapsed:.1f} s.",
        "metrics": {
            "engine": "OpenMM",
            "forceField": "Amber14 + OBC2 implicit solvent",
            "platform": platform_name,
            "temperatureKelvin": temperature,
            "timeStepFemtoseconds": 2.0,
            "steps": steps,
            "simulatedPicoseconds": round(steps * 0.002, 4),
            "runtimeSeconds": round(elapsed, 3),
            "finalPotentialEnergyKjMol": round(float(state.getPotentialEnergy().value_in_unit(kilojoule_per_mole)), 3),
            **analysis,
        },
        "artifacts": [artifact(prepared, "md_prepared_pdb"), artifact(trajectory, "trajectory_dcd"), artifact(state_log, "state_csv"), artifact(final_pdb, "md_final_pdb")],
        "primaryPdb": final_pdb.name,
        "warnings": ["This short protein-only implicit-solvent trajectory is a real OpenMM calculation, but not an equilibrated production simulation or evidence of binding stability."],
    }


def analyze_trajectory(topology: Path, trajectory: Path) -> dict[str, Any]:
    import warnings
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        import MDAnalysis as mda
        from MDAnalysis.analysis import rms

    universe = mda.Universe(str(topology), str(trajectory))
    protein = universe.select_atoms("protein")
    backbone = universe.select_atoms("backbone")
    radii: list[float] = []
    for _ in universe.trajectory:
        radii.append(float(protein.radius_of_gyration()))
    rmsd = rms.RMSD(backbone, backbone, ref_frame=0).run().results.rmsd[:, 2].tolist() if len(backbone) else []
    return {
        "frames": len(universe.trajectory),
        "backboneRmsdAngstroms": [round(float(value), 4) for value in rmsd],
        "radiusOfGyrationAngstroms": [round(float(value), 4) for value in radii],
        "finalBackboneRmsdAngstroms": round(float(rmsd[-1]), 4) if rmsd else None,
    }


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--job-dir", required=True)
    parser.add_argument("--input", required=True)
    args = parser.parse_args()
    job_dir = Path(args.job_dir).resolve()
    job_dir.mkdir(parents=True, exist_ok=True)
    payload = json.loads(Path(args.input).read_text())
    tool = payload.get("tool")
    params = payload.get("parameters") if isinstance(payload.get("parameters"), dict) else {}
    structure = Path(payload.get("structurePath", "")).resolve()
    smiles = payload.get("smiles") if isinstance(payload.get("smiles"), str) else ""
    started = time.time()

    if tool == "status":
        result = {"summary": "Local molecular-compute environment is ready.", "metrics": {"engines": package_versions()}, "artifacts": [], "warnings": []}
    elif tool == "prepare_protein":
        result = prepare_protein(structure, job_dir, params)
    elif tool == "prepare_ligand":
        result = prepare_ligand(smiles, job_dir)
    elif tool == "dock":
        result = dock(structure, smiles, job_dir, params)
    elif tool == "md":
        result = molecular_dynamics(structure, job_dir, params)
    else:
        raise ValueError("Unsupported local compute tool.")

    result.update({"tool": tool, "engineVersions": package_versions(), "totalRuntimeSeconds": round(time.time() - started, 3)})
    emit(result)


if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        emit({"error": type(error).__name__, "message": str(error)[:1200]})
        raise SystemExit(1)
