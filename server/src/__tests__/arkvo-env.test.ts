import { afterEach, describe, expect, it } from "vitest";
import { buildArkvoEnv } from "../adapters/utils.js";

const ORIGINAL_ARKVO_API_URL = process.env.ARKVO_API_URL;
const ORIGINAL_ARKVO_LISTEN_HOST = process.env.ARKVO_LISTEN_HOST;
const ORIGINAL_ARKVO_LISTEN_PORT = process.env.ARKVO_LISTEN_PORT;
const ORIGINAL_HOST = process.env.HOST;
const ORIGINAL_PORT = process.env.PORT;

afterEach(() => {
  if (ORIGINAL_ARKVO_API_URL === undefined) delete process.env.ARKVO_API_URL;
  else process.env.ARKVO_API_URL = ORIGINAL_ARKVO_API_URL;

  if (ORIGINAL_ARKVO_LISTEN_HOST === undefined) delete process.env.ARKVO_LISTEN_HOST;
  else process.env.ARKVO_LISTEN_HOST = ORIGINAL_ARKVO_LISTEN_HOST;

  if (ORIGINAL_ARKVO_LISTEN_PORT === undefined) delete process.env.ARKVO_LISTEN_PORT;
  else process.env.ARKVO_LISTEN_PORT = ORIGINAL_ARKVO_LISTEN_PORT;

  if (ORIGINAL_HOST === undefined) delete process.env.HOST;
  else process.env.HOST = ORIGINAL_HOST;

  if (ORIGINAL_PORT === undefined) delete process.env.PORT;
  else process.env.PORT = ORIGINAL_PORT;
});

describe("buildArkvoEnv", () => {
  it("prefers an explicit ARKVO_API_URL", () => {
    process.env.ARKVO_API_URL = "http://localhost:4100";
    process.env.ARKVO_LISTEN_HOST = "127.0.0.1";
    process.env.ARKVO_LISTEN_PORT = "3101";

    const env = buildArkvoEnv({ id: "agent-1", companyId: "company-1" });

    expect(env.ARKVO_API_URL).toBe("http://localhost:4100");
  });

  it("uses runtime listen host/port when explicit URL is not set", () => {
    delete process.env.ARKVO_API_URL;
    process.env.ARKVO_LISTEN_HOST = "0.0.0.0";
    process.env.ARKVO_LISTEN_PORT = "3101";
    process.env.PORT = "3100";

    const env = buildArkvoEnv({ id: "agent-1", companyId: "company-1" });

    expect(env.ARKVO_API_URL).toBe("http://localhost:3101");
  });

  it("formats IPv6 hosts safely in fallback URL generation", () => {
    delete process.env.ARKVO_API_URL;
    process.env.ARKVO_LISTEN_HOST = "::1";
    process.env.ARKVO_LISTEN_PORT = "3101";

    const env = buildArkvoEnv({ id: "agent-1", companyId: "company-1" });

    expect(env.ARKVO_API_URL).toBe("http://[::1]:3101");
  });
});
