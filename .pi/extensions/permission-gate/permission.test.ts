import { describe, it, expect } from "vitest";
import { firstUnsafeSegment, isSafeBash, parseExtraPrefixes, getSafePrefixes, splitSegments } from "./index.ts";

describe("isSafeBash", () => {
  it("allows whitelisted read-only commands", () => {
    expect(isSafeBash("ls -la")).toBe(true);
    expect(isSafeBash("cat /etc/hosts")).toBe(true);
    expect(isSafeBash("git log --oneline")).toBe(true);
    expect(isSafeBash("grep -r pattern .")).toBe(true);
    expect(isSafeBash("rg pattern src/")).toBe(true);
    expect(isSafeBash("sed -n '1,20p' file.ts")).toBe(true);
  });
  it("allows routine filesystem scaffolding (cp/mv/mkdir/touch)", () => {
    expect(isSafeBash("cp a b")).toBe(true);
    expect(isSafeBash("mv old new")).toBe(true);
    expect(isSafeBash("mkdir -p sub/dir")).toBe(true);
    expect(isSafeBash("touch foo.md")).toBe(true);
  });
  it("preserves trailing-whitespace word boundary on fs prefixes", () => {
    // Without the trailing space, "cp" would match "cpufetch". With it, these stay blocked.
    expect(isSafeBash("cpufetch")).toBe(false);
    expect(isSafeBash("mvtool")).toBe(false);
    expect(isSafeBash("mkdiroops")).toBe(false);
    expect(isSafeBash("touchscreen")).toBe(false);
  });
  it("blocks non-whitelisted commands", () => {
    expect(isSafeBash("rm -rf /")).toBe(false);
    expect(isSafeBash("sudo anything")).toBe(false);
    expect(isSafeBash("docker compose up")).toBe(false);
  });
  it("handles leading whitespace", () => {
    expect(isSafeBash("   ls")).toBe(true);
  });
  it("erlaubt git als ganze Familie", () => {
    // Vorher waren nur Lese-Unterbefehle drin. Sobald der Agent committen
    // oder taggen soll, ist das eine Bremse ohne Zweck.
    expect(isSafeBash("git log")).toBe(true);
    expect(isSafeBash("git push origin main")).toBe(true);
    expect(isSafeBash("git commit -m x")).toBe(true);
  });

  it("erlaubt die Werkzeuge, mit denen ein Agent tatsächlich arbeitet", () => {
    expect(isSafeBash("cd ~/projects/phi-agent")).toBe(true);
    expect(isSafeBash("npm test")).toBe(true);
    expect(isSafeBash("npx vitest run")).toBe(true);
    expect(isSafeBash("node bin/phi.mjs")).toBe(true);
    expect(isSafeBash("mise use -g npm:@phi-agent/phi-agent")).toBe(true);
    expect(isSafeBash("curl -s https://registry.npmjs.org/x")).toBe(true);
    expect(isSafeBash("gh run list")).toBe(true);
  });

  it("prüft jedes Segment, nicht nur das erste Wort", () => {
    // Das war das Loch: "ls; rm -rf ~" begann mit "ls" und kam durch.
    expect(isSafeBash("ls; rm -rf ~")).toBe(false);
    expect(isSafeBash("ls && rm -rf ~")).toBe(false);
    expect(isSafeBash("cat x | rm -rf ~")).toBe(false);
    expect(isSafeBash("ls || rm -rf ~")).toBe(false);
    expect(firstUnsafeSegment("ls; rm -rf ~")).toBe("rm");
  });

  it("lässt harmlose Ketten durch", () => {
    expect(isSafeBash("cd ~/projects && npm test")).toBe(true);
    expect(isSafeBash("cat x | jq . | head -5")).toBe(true);
    expect(isSafeBash("git status && git diff")).toBe(true);
    expect(isSafeBash("FOO=1 BAR=x npm test")).toBe(true);
  });

  it("verträgt führende Zuweisungen und reine Zuweisungssegmente", () => {
    expect(isSafeBash("PHI=/tmp/x; ls")).toBe(true);
    expect(isSafeBash("FOO=1 npm test")).toBe(true);
    expect(splitSegments("A=1 B=2 ls")).toEqual(["ls"]);
    expect(isSafeBash("X=1; rm -rf ~")).toBe(false);
  });

  it("trennt nicht innerhalb von Anführungszeichen", () => {
    expect(splitSegments('echo "a; rm -rf /"')).toEqual(['echo "a; rm -rf /"']);
    expect(isSafeBash('echo "a; rm -rf /"')).toBe(true);
    expect(splitSegments("echo 'x|y'")).toEqual(["echo 'x|y'"]);
  });

  it("rm bleibt draußen, auch wenn PHI_BASH_ALLOW es nicht hinzufügt", () => {
    expect(isSafeBash("rm -rf junk", ["ls", "cat"])).toBe(false);
  });
  it("respects an explicit prefix list (PHI_BASH_ALLOW shape)", () => {
    const extra = ["make ", "docker compose ps"];
    expect(isSafeBash("make test", extra)).toBe(true);
    expect(isSafeBash("docker compose ps", extra)).toBe(true);
    expect(isSafeBash("docker compose down", extra)).toBe(false);
  });
});

describe("parseExtraPrefixes", () => {
  it("returns empty for undefined / empty / whitespace", () => {
    expect(parseExtraPrefixes(undefined)).toEqual([]);
    expect(parseExtraPrefixes("")).toEqual([]);
    expect(parseExtraPrefixes("   ")).toEqual([]);
  });
  it("splits on comma and trims leading whitespace, preserving trailing space as word boundary", () => {
    expect(parseExtraPrefixes("make , docker compose ps,  bun run")).toEqual([
      "make ",
      "docker compose ps",
      "bun run",
    ]);
  });
  it("drops empty / whitespace-only segments", () => {
    expect(parseExtraPrefixes("a,,b,")).toEqual(["a", "b"]);
    expect(parseExtraPrefixes("a,   ,b")).toEqual(["a", "b"]);
  });
});

describe("getSafePrefixes", () => {
  it("merges builtins with PHI_BASH_ALLOW from the env", () => {
    const prev = process.env.PHI_BASH_ALLOW;
    process.env.PHI_BASH_ALLOW = "make ,docker compose ps";
    try {
      const all = getSafePrefixes();
      expect(all).toContain("ls"); // builtin still present
      expect(all).toContain("make ");
      expect(all).toContain("docker compose ps");
    } finally {
      if (prev === undefined) delete process.env.PHI_BASH_ALLOW;
      else process.env.PHI_BASH_ALLOW = prev;
    }
  });
});
