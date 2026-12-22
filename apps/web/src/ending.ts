import * as Round from "@girazo/rules/round";
import * as Run from "@girazo/rules/run";

export const isOver = Run.StageSchema.isAnyOf(["Lost", "Won"]);

/** Giving up is not a move: the run is closed from outside the rules. */
export const abandon = (run: Run.Run): Run.Run => ({
  ...run,
  round: { ...run.round, phase: Round.PhaseSchema.cases.Finished.make({}) },
  stage: Run.StageSchema.cases.Lost.make({}),
});
