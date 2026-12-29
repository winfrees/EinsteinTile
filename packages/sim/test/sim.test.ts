import assert from "node:assert/strict";
import { test } from "node:test";

import { formatComparison, formatReport, summarize, toCsv, toJson, toMoveCsv } from "../src/report.js";
import { DEFAULT_SETUP, rng, runGame, runSimulation } from "../src/runner.js";
import type { SimSetup } from "../src/types.js";

function setup(overrides: Partial<SimSetup> = {}): SimSetup {
  return {
    ...DEFAULT_SETUP,
    games: 6,
    seed: 42,
    config: { boardRadius: 2, inventory: { right: 8, left: 1 }, captureRule: "soft" },
    players: [
      { label: "A", level: "greedy" },
      { label: "B", level: "random" },
    ],
    ...overrides,
  };
}

test("a game is fully determined by its setup and seed", () => {
  const a = runGame(setup(), 3);
  const b = runGame(setup(), 3);

  assert.equal(a.seed, b.seed);
  assert.deepEqual(a.finalScores, b.finalScores);
  assert.deepEqual(a.tiles, b.tiles);
  assert.equal(a.turns, b.turns);
  assert.equal(a.winner, b.winner);

  // A different index is a different game.
  const c = runGame(setup(), 4);
  assert.notEqual(c.seed, a.seed);
});

test("records are internally consistent", () => {
  const result = runSimulation(setup({ games: 8 }));
  assert.equal(result.records.length, 8);

  for (const r of result.records) {
    assert.equal(r.placements + r.passes, r.turns);
    assert.ok(r.turns > 0);
    assert.equal(r.tiles[0] + r.tiles[1] >= 0, true);
    assert.ok(r.largestCascade >= 0);
    assert.ok(r.leadChanges >= 0);
    assert.ok(!r.capped, "a small board should never hit the turn cap");

    if (r.firstConversionTurn === null) {
      assert.equal(r.conversions[0] + r.conversions[1], 0);
    } else {
      assert.ok(r.conversions[0] + r.conversions[1] > 0);
      assert.ok(r.firstConversionTurn <= r.turns);
    }

    // The winner label must be independent of which seat a contestant took.
    if (r.winner === "draw") assert.equal(r.winnerLabel, "draw");
    else {
      const expected = (r.winner === 0) !== r.swapped ? "A" : "B";
      assert.equal(r.winnerLabel, expected);
    }
  }
});

test("seats alternate so first-player advantage cannot hide", () => {
  const result = runSimulation(setup({ games: 8, alternateSeats: true }));
  const swapped = result.records.filter((r) => r.swapped).length;
  assert.equal(swapped, 4, "half the games should have reversed seating");

  const fixed = runSimulation(setup({ games: 8, alternateSeats: false }));
  assert.equal(fixed.records.filter((r) => r.swapped).length, 0);
});

test("the summary accounts for every game", () => {
  const result = runSimulation(setup({ games: 10 }));
  const s = summarize(result.records);

  assert.equal(s.games, 10);
  assert.equal(s.wins.A + s.wins.B + s.wins.draw, 10);
  assert.equal(s.bySeat.first + s.bySeat.second + s.bySeat.draw, 10);
  assert.ok(s.winRateA >= 0 && s.winRateA <= 1);
  assert.ok(s.standardError >= 0 && s.standardError <= 0.5);
  assert.ok(s.placements.min <= s.placements.mean && s.placements.mean <= s.placements.max);
  assert.ok(s.gamesWithConversion >= 0 && s.gamesWithConversion <= 1);
});

test("per-move data is collected only when asked for", () => {
  const without = runGame(setup(), 0);
  assert.equal(without.moves, undefined);

  const with_ = runGame(setup({ collectMoves: true }), 0);
  assert.ok(with_.moves);
  assert.equal(with_.moves!.length, with_.turns);

  let converted = 0;
  for (const m of with_.moves!) {
    assert.ok(m.maxThreat >= 0 && m.maxThreat <= 1);
    assert.ok(m.turn >= 1 && m.turn <= with_.turns);
    if (m.orientation === null) assert.equal(m.hand, null);
    else assert.equal(m.hand, m.orientation >= 6 ? "left" : "right");
    converted += m.conversions;
  }
  assert.equal(converted, with_.conversions[0] + with_.conversions[1]);
});

test("CSV export has one row per game and a matching header", () => {
  const result = runSimulation(setup({ games: 5 }));
  const lines = toCsv(result.records).trim().split("\n");

  assert.equal(lines.length, 6, "header plus one row per game");
  const columns = lines[0].split(",").length;
  for (const line of lines.slice(1)) {
    assert.equal(line.split(",").length, columns, "every row must match the header");
  }
});

test("per-move CSV is empty without move collection and populated with it", () => {
  const bare = runSimulation(setup({ games: 3 }));
  assert.equal(toMoveCsv(bare.records).trim().split("\n").length, 1, "header only");

  const full = runSimulation(setup({ games: 3, collectMoves: true }));
  const rows = toMoveCsv(full.records).trim().split("\n");
  const expected = full.records.reduce((a, r) => a + (r.moves?.length ?? 0), 0);
  assert.equal(rows.length, expected + 1);
});

test("JSON export round-trips and carries the setup and summary", () => {
  const result = runSimulation(setup({ games: 4 }));
  const parsed = JSON.parse(toJson(result));

  assert.equal(parsed.records.length, 4);
  assert.equal(parsed.setup.games, 4);
  assert.equal(parsed.config.captureRule, "soft");
  assert.equal(parsed.summary.games, 4);
  assert.equal(parsed.summary.wins.A + parsed.summary.wins.B + parsed.summary.wins.draw, 4);
});

test("reports render without throwing on any outcome", () => {
  const result = runSimulation(setup({ games: 4 }));
  const text = formatReport(result);
  assert.match(text, /win rate/);
  assert.match(text, /conversions/);

  const comparison = formatComparison([result, result], "captureShare");
  assert.equal(comparison.split("\n").length, 4, "header, rule, two rows");
});

test("a mirror match is close to even, and a stronger player is not", () => {
  // Most games on this small board are drawn, so 12 games can leave only two
  // decided ones. 60 leaves enough for the share to mean something.
  const mirror = summarize(
    runSimulation(
      setup({ games: 60, players: [{ label: "A", level: "greedy" }, { label: "B", level: "greedy" }] }),
    ).records,
  );
  assert.ok(
    Math.abs(mirror.winRateA - 0.5) < 0.25,
    `a mirror match should not be lopsided, got ${mirror.winRateA}`,
  );

  const uneven = summarize(
    runSimulation(
      setup({
        games: 12,
        config: { boardRadius: 3, captureRule: "soft" },
        players: [{ label: "A", level: "greedy" }, { label: "B", level: "random" }],
      }),
    ).records,
  );
  assert.ok(
    uneven.winRateA > 0.5,
    `greedy should beat random, got ${uneven.winRateA}`,
  );
});

test("every level runs through the harness, including search", () => {
  // A PlayerSetup omitting width/replyWidth used to build an options object
  // carrying `width: undefined`, which overwrote the AI's default and left the
  // search with no candidates at all. The sandbox's default matchup is deep vs
  // normal, so this crashed the first game of the default batch.
  for (const level of ["random", "greedy", "search"] as const) {
    const record = runGame(
      setup({ players: [{ label: "A", level }, { label: "B", level }] }),
      0,
    );
    assert.ok(record.turns > 0, `${level} produced no turns`);
    assert.ok(record.placements > 0, `${level} placed nothing`);
  }
});

test("explicit widths are honoured and narrow ones still play", () => {
  const record = runGame(
    setup({
      players: [
        { label: "A", level: "search", width: 2, replyWidth: 1 },
        { label: "B", level: "search" },
      ],
    }),
    0,
  );
  assert.ok(record.turns > 0);
});

test("repeated games are counted and get no error margin", () => {
  const record = runGame(setup(), 0);
  const result = runSimulation(setup({ games: 4 }));
  assert.equal(summarize(result.records).distinctGames, 4);
  assert.match(formatReport(result), /1 s\.e\./);

  const repeated = { ...result, records: [record, record, record, record] };
  assert.equal(summarize(repeated.records).distinctGames, 1);
  assert.match(formatReport(repeated), /only 1 of 4 games are distinct/);
});

test("the first draws of a batch do not step in a pattern", () => {
  // Games are seeded 7919 apart. Successive first draws must not differ by a
  // constant, or a short batch walks through the openings instead of sampling.
  const first = Array.from({ length: 60 }, (_, i) => rng(1 + i * 7919)());
  const steps = first.slice(1).map((x, i) => (((x - first[i]) % 1) + 1) % 1);
  assert.ok(new Set(steps.map((d) => d.toFixed(2))).size > 25, "steps between games repeat");
  assert.equal(rng(7)(), rng(7)());
});
