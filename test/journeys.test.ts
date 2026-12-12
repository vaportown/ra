// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

const cli = fileURLToPath(new URL("../src/cli.ts", import.meta.url));
test("an agent discovers a journey without loading the app and replays its fixture once", (t) => {
  const root = mkdtempSync(join(tmpdir(), "vlint-journey-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(join(root, "tests"));
  writeFileSync(join(root, "vlint.config.ts"), 'throw Error("map discovery ran the app")');
  const journey = {
    title: "Move a meeting", start: "Example week", cwd: "tests", sources: ["tests/replay.mjs"],
    run: [process.execPath, "replay.mjs", "Tuesday at 10"],
    steps: [{ action: "Choose Tuesday", expect: "Meeting at 10", image: "week.png" }],
  };
  const script = join(root, "tests/replay.mjs");
  writeFileSync(script, 'import {writeFileSync} from "node:fs"; if(process.argv[2]!=="Tuesday at 10")process.exit(4); writeFileSync(process.env.VLINT_WALK_DIR+"/week.png","example bytes");');
  const map = { version: 1, journeys: { move: journey } };
  const file = join(root, "vlint.journeys.json");
  writeFileSync(file, JSON.stringify(map));
  const run = (...args: string[]) => spawnSync(process.execPath, [cli, ...args, "--json"], { cwd: join(root, "tests"), encoding: "utf8" });
  assert.deepEqual(JSON.parse(run("map").stdout), map);
  assert.ok(!existsSync(join(root, ".vlint")));
  assert.equal(run("walk", "missing").status, 2);
  const first = run("walk", "move");
  assert.equal(first.status, 0, first.stderr);
  const receipt = JSON.parse(first.stdout);
  assert.deepEqual(JSON.parse(readFileSync(join(root, receipt.directory, "walk.json"), "utf8")), receipt);
  assert.equal(receipt.passed, true);

  writeFileSync(script, 'console.log("no image in this run")');
  const missing = run("walk", "move");
  assert.equal(missing.status, 1);
  assert.match(JSON.parse(missing.stdout).error, /week.png/);
  const second = JSON.parse(missing.stdout);
  assert.notEqual(second.directory, receipt.directory);
  assert.match(readFileSync(join(root, second.directory, "replay.log"), "utf8"), /no image in this run/);
  writeFileSync(script, 'process.exit(7)');
  assert.match(JSON.parse(run("walk", "move").stdout).error, /exit 7/);

  journey.sources[0] = "missing.mjs";
  writeFileSync(file, JSON.stringify(map));
  assert.equal(run("map").status, 2);
});

test("legacy projects keep their snapshots, replay command, and evidence paths", async (t) => {
  const { findConfig } = await import("../src/config.ts");
  const { workDirectory } = await import("../src/run.ts");
  const root = mkdtempSync(join(tmpdir(), "vlint-legacy-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const file = join(root, "ra.config.ts");
  writeFileSync(file, "throw Error('map loaded config')");
  assert.equal(findConfig(root), file);
  assert.equal(workDirectory({ root, file }, "snap"), join(root, ".ra/snap"));
  const run = (...args: string[]) => spawnSync(process.execPath, [cli, ...args, "--json"], { cwd: root, encoding: "utf8", env: { ...process.env, PATH: "" } });
  const journey = {
    title: "Replay", start: "Fixture", sources: ["ra.config.ts"],
    steps: [{ action: "Run", expect: "Success" }], run: ["ra", "--version"],
  };
  const map = join(root, "ra.journeys.json");
  writeFileSync(map, JSON.stringify({ version: 1, journeys: { version: journey, env: {
    ...journey, run: [process.execPath, "-e", "if(!process.env.RA_WALK_DIR || process.env.RA_WALK_DIR !== process.env.VLINT_WALK_DIR)process.exit(1)"],
  } } }));
  for (const id of ["version", "env"]) {
    const result = run("walk", id);
    assert.equal(result.status, 0, result.stderr);
    assert.match(JSON.parse(result.stdout).directory, /^\.ra\/walks\//);
  }
  const primary = join(root, "vlint.config.js");
  writeFileSync(primary, "throw Error('map loaded config')");
  assert.equal(findConfig(root), primary);
  writeFileSync(join(root, "vlint.journeys.json"), JSON.stringify({ version: 1, journeys: { primary: journey } }));
  assert.deepEqual(Object.keys(JSON.parse(run("map").stdout).journeys), ["primary"]);
});
