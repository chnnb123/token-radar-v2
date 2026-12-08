// Token Radar v2 entrypoint.
// Reads the sealed snapshot, builds the radar, and writes the board,
// dossier, dashboard bundle and screenshots into the output directory.
import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { boardIssue, buildRadar, dataScript, parseSnapshot } from "./lib/model.ts";
import { buildDossier } from "./vendor/makefun-board.ts";

const here = dirname(fileURLToPath(import.meta.url));

function pickFlag(argv: string[], name: string): string | undefined {
  const at = argv.indexOf(name);
  return at >= 0 ? argv[at + 1] : undefined;
}

function locateSnapshot(argv: string[]): string {
  const named = pickFlag(argv, "--input") ?? process.env.MAKEFUN_INPUT;
  const candidates = named
    ? [named]
    : ["/input/snapshot.json", join(here, "input", "snapshot.json"), "snapshot.json"];
  for (const candidate of candidates) {
    if (candidate && existsSync(candidate)) return resolve(candidate);
  }
  throw new Error(`snapshot not found; tried ${candidates.join(", ")}`);
}

function locateOutput(argv: string[]): string {
  const named = pickFlag(argv, "--output") ?? process.env.MAKEFUN_OUTPUT_DIR;
  return resolve(named ?? "/output");
}

function emitJson(path: string, value: unknown): void {
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`, "utf8");
}

function copyTree(from: string, to: string): void {
  if (existsSync(from)) cpSync(from, to, { recursive: true });
}

function run(argv: string[]): void {
  const snapshotPath = locateSnapshot(argv);
  const outDir = locateOutput(argv);
  mkdirSync(outDir, { recursive: true });

  const snapshot = parseSnapshot(readFileSync(snapshotPath, "utf8"));
  const { board, radar } = buildRadar(snapshot);

  const problem = boardIssue(board, snapshot);
  if (problem) throw new Error(`board failed its own checks: ${problem}`);

  emitJson(join(outDir, "board.json"), { rows: board });
  writeFileSync(join(outDir, "data.js"), dataScript(radar), "utf8");
  copyTree(join(here, "dashboard"), join(outDir, "dashboard"));
  copyTree(join(here, "screenshots"), join(outDir, "screenshots"));
  writeFileSync(join(outDir, "dossier.json"), buildDossier(outDir, { text_max_bytes: 65536 }), "utf8");

  const summary = [
    `ranked ${board.length} of ${snapshot.protocols.length} protocols`,
    `watchlist ${radar.watchlist_covered}/${radar.watchlist}`,
    `verdicts FARM ${radar.verdicts.FARM} / MARGINAL ${radar.verdicts.MARGINAL} / SKIP ${radar.verdicts.SKIP}`,
    `wrote ${outDir}`,
  ];
  console.log(summary.join("; "));
}

run(process.argv.slice(2));
