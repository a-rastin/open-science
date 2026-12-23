import { describe, expect, it } from "vitest";
import {
  BUILD_COMPILE_PATTERN,
  PRODUCTION_INSTALL_PATTERN,
  activeStageLines,
  parseDockerfileStages,
  readDockerfile,
  resolveStageReference,
} from "./spec-07-ticket-06-harness";

describe("spec-07-ticket-06 multi-stage Node 24 application image", () => {
  it("builds TypeScript in a builder stage and runs the compiled server from node:24-bookworm-slim", () => {
    const stages = parseDockerfileStages(readDockerfile());

    expect(
      stages.length,
      "Dockerfile must define separate build and runtime stages",
    ).toBeGreaterThanOrEqual(2);
    expect(stages[0].from).toBe("node:24-bookworm-slim");
    const runtime = stages[stages.length - 1];
    expect(runtime.from).toBe("node:24-bookworm-slim");

    const builderStages = stages.slice(0, -1);
    const builderBody = builderStages.map((stage) => stage.body).join("\n");
    expect(
      builderBody,
      "the builder stage must install dependencies and compile TypeScript",
    ).toMatch(/npm\s+(?:ci|install)/i);
    expect(
      builderBody,
      "the builder stage must compile TypeScript before runtime",
    ).toMatch(BUILD_COMPILE_PATTERN);

    expect(
      runtime.body,
      "the runtime stage must copy the compiled dist output from the builder",
    ).toMatch(/COPY\s+[^\n]*--from=\S+[^\n]*\bdist\b|COPY\s+--from=\S+\s+[^\n]*\bdist\b|COPY\s+--from=\S+\s+[^\n]*\/dist\b/i);
    expect(
      runtime.body,
      "the runtime stage must start the compiled server entry point dist/app/server.js",
    ).toMatch(/(?:CMD|ENTRYPOINT)[^\n]*dist\/app\/server\.js/i);
  });

  it("uses production dependencies only and keeps build tooling out of the runtime stage", () => {
    const stages = parseDockerfileStages(readDockerfile());
    const runtime = stages[stages.length - 1];

    for (const line of activeStageLines(runtime)) {
      expect(
        line,
        "the runtime stage must not run a TypeScript build or install build tooling",
      ).not.toMatch(/\bnpm\s+run\s+build\b|\bnpx\s+tsc\b|\btsc\b|\btypescript\b/i);
      if (/\bnpm\s+(?:ci|install)\b/i.test(line)) {
        expect(
          line,
          "runtime npm installs must exclude development dependencies",
        ).toMatch(/--omit[=\s]+dev|--production/i);
      }
    }

    const runtimeInstallsProd = PRODUCTION_INSTALL_PATTERN.test(runtime.body);
    const nodeModulesCopies = Array.from(
      runtime.body.matchAll(/COPY\s+--from=(\S+)\s+([^\n]*)/gi),
    ).filter((match) => /\bnode_modules\b/.test(match[2]));
    const copiesProdStage = nodeModulesCopies.some((match) => {
      const source = resolveStageReference(stages, match[1]);
      return source ? PRODUCTION_INSTALL_PATTERN.test(source.body) : false;
    });

    expect(
      runtimeInstallsProd || copiesProdStage,
      "the runtime image must contain production dependencies only, either installed with --omit=dev or copied from a production-only deps stage",
    ).toBe(true);
  });
});
