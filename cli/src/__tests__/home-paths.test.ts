import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  describeLocalInstancePaths,
  expandHomePrefix,
  resolveArkvoHomeDir,
  resolveArkvoInstanceId,
} from "../config/home.js";

const ORIGINAL_ENV = { ...process.env };

describe("home path resolution", () => {
  afterEach(() => {
    process.env = { ...ORIGINAL_ENV };
  });

  it("defaults to ~/.arkvo and default instance", () => {
    delete process.env.ARKVO_HOME;
    delete process.env.ARKVO_INSTANCE_ID;

    const paths = describeLocalInstancePaths();
    expect(paths.homeDir).toBe(path.resolve(os.homedir(), ".arkvo"));
    expect(paths.instanceId).toBe("default");
    expect(paths.configPath).toBe(path.resolve(os.homedir(), ".arkvo", "instances", "default", "config.json"));
  });

  it("supports ARKVO_HOME and explicit instance ids", () => {
    process.env.ARKVO_HOME = "~/arkvo-home";

    const home = resolveArkvoHomeDir();
    expect(home).toBe(path.resolve(os.homedir(), "arkvo-home"));
    expect(resolveArkvoInstanceId("dev_1")).toBe("dev_1");
  });

  it("rejects invalid instance ids", () => {
    expect(() => resolveArkvoInstanceId("bad/id")).toThrow(/Invalid instance id/);
  });

  it("expands ~ prefixes", () => {
    expect(expandHomePrefix("~")).toBe(os.homedir());
    expect(expandHomePrefix("~/x/y")).toBe(path.resolve(os.homedir(), "x/y"));
  });
});
