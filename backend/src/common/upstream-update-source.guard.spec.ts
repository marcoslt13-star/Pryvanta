import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Pryvanta never takes a build, a release or an image from Monize, the project
 * it is forked from. Links that credit it, and issue references, are fine.
 * docs/future-plans/pryvanta-update-infrastructure.md.
 */
const REPO_ROOT = join(__dirname, "../../..");

const UPSTREAM_SOURCE = [
  /api\.github\.com\/repos\/kenlasko\//i,
  /github\.com\/kenlasko\/monize\/releases/i,
  /raw\.githubusercontent\.com\/kenlasko\//i,
  /ghcr\\?\.io\/kenlasko\//i,
  /owner:\s*kenlasko\b/i,
  // A chart names an image without its registry: `repository: owner/name`.
  /kenlasko\/monize-(backend|frontend)\b/i,
];

const SHIPPED = [
  "backend/src",
  "backend/Dockerfile",
  "frontend/src",
  "frontend/Dockerfile",
  "desktop",
  "helm",
  "scripts",
  "website/docs/*.md",
  ".github/workflows",
  "docker-compose*.yml",
  ".env.example",
  "README.md",
];

const isTest = (path: string): boolean =>
  /\.(spec|test)\.[cm]?[jt]sx?$/.test(path);

const namesUpstream = (text: string): boolean =>
  UPSTREAM_SOURCE.some((pattern) => pattern.test(text));

describe("upstream update sources", () => {
  it("recognises each kind of upstream source and leaves a credit alone", () => {
    for (const source of [
      "https://api.github.com/repos/kenlasko/monize/releases/latest",
      "https://github.com/kenlasko/monize/releases/latest",
      "https://raw.githubusercontent.com/kenlasko/monize/main/x.ps1",
      "image: ghcr.io/kenlasko/monize-backend:latest",
      "  owner: kenlasko",
      "    repository: kenlasko/monize-backend",
    ]) {
      expect(namesUpstream(source)).toBe(true);
    }
    expect(namesUpstream("A fork of https://github.com/kenlasko/monize")).toBe(
      false,
    );
  });

  it("finds none in anything that is built, deployed or published", () => {
    const files = execFileSync("git", ["ls-files", "--", ...SHIPPED], {
      cwd: REPO_ROOT,
      encoding: "utf8",
    })
      .split("\n")
      .filter((path) => path !== "" && !isTest(path));
    expect(files.length).toBeGreaterThan(100);

    const offenders = files.filter((path) =>
      namesUpstream(readFileSync(join(REPO_ROOT, path), "utf8")),
    );
    expect(offenders).toEqual([]);
  });
});
