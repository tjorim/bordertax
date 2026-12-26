// @vitest-environment node
import { spawn } from "node:child_process";
import { request } from "node:http";
import { existsSync, readFileSync } from "node:fs";
import { once } from "node:events";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { startHttpServer } from "../../mcp/http";
import { calculate } from "../../src/tax/index";
import { DEFAULT_INPUTS } from "../../src/tax/defaults";
import { parseStrictTaxInputs } from "../../src/tax/strict";

// The MCP server reports the application version, so it must track package.json.
const packageVersion = JSON.parse(readFileSync("package.json", "utf8")).version as string;

let server: ReturnType<typeof startHttpServer>;
let url: string;
const clients: Client[] = [];
async function connect() {
  const client = new Client({ name: "http-test", version: "1" });
  clients.push(client);
  await client.connect(new StreamableHTTPClientTransport(new URL(`${url}/mcp`)));
  return client;
}
beforeEach(async () => {
  server = startHttpServer({
    port: 0,
    host: "127.0.0.1",
    allowedOrigins: ["https://allowed.example"],
  });
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Missing server address");
  url = `http://127.0.0.1:${address.port}`;
});
afterEach(async () => {
  await Promise.all(clients.splice(0).map((client) => client.close()));
  server.closeAllConnections();
  await new Promise<void>((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve())),
  );
  vi.restoreAllMocks();
});
describe("stateless HTTP MCP", () => {
  it("reports the built source commit in health", async () => {
    const previous = process.env.APP_COMMIT;
    process.env.APP_COMMIT = "a".repeat(40);
    try {
      expect(await (await fetch(`${url}/healthz`)).json()).toEqual({
        status: "ok",
        version: packageVersion,
        commit: "a".repeat(40),
      });
    } finally {
      if (previous === undefined) delete process.env.APP_COMMIT;
      else process.env.APP_COMMIT = previous;
    }
  });
  it("lists tools and publishes the registered capability contract", async () => {
    const client = await connect();
    const tools = (await client.listTools()).tools;
    const manifest = await (await fetch(`${url}/api/mcp/capabilities`)).json();
    expect(manifest).toEqual({
      contract_version: 1,
      enabled: true,
      mount_path: "/mcp",
      version: packageVersion,
      tools: tools.map(({ name }) => ({
        name,
        effect: "read",
        requires_confirmation: false,
        access: {},
      })),
      resources: [],
      prompts: [],
    });
    expect(tools.map(({ name }) => name)).toEqual([
      "get_capabilities",
      "calculate_tax",
      "compare_scenarios",
    ]);
  });
  it("calculates engine parity, compares scenarios and returns tool validation errors", async () => {
    const client = await connect();
    const result = await client.callTool({ name: "calculate_tax", arguments: DEFAULT_INPUTS });
    expect((result.structuredContent as Record<string, unknown>)?.result).toEqual(
      calculate(parseStrictTaxInputs(DEFAULT_INPUTS)),
    );
    const comparison = await client.callTool({
      name: "compare_scenarios",
      arguments: {
        base: DEFAULT_INPUTS,
        overrides: { annualStatements: [{ taxableWage: 70000, wageTaxWithheld: 0 }] },
      },
    });
    expect(comparison.isError).not.toBe(true);
    expect((comparison.structuredContent as Record<string, unknown>)?.b).toEqual(
      calculate(
        parseStrictTaxInputs({
          ...DEFAULT_INPUTS,
          annualStatements: [{ taxableWage: 70000, wageTaxWithheld: 0 }],
        }),
      ),
    );
    expect(
      (
        await client.callTool({
          name: "calculate_tax",
          arguments: {
            ...DEFAULT_INPUTS,
            annualStatements: [{ taxableWage: -1, wageTaxWithheld: 0 }],
          },
        })
      ).isError,
    ).toBe(true);
  });
  it("isolates concurrent requests", async () => {
    const [a, b] = await Promise.all([connect(), connect()]);
    const salaries = [61000, 92000];
    const results = await Promise.all(
      [a, b].map((client, i) =>
        client.callTool({
          name: "calculate_tax",
          arguments: {
            ...DEFAULT_INPUTS,
            annualStatements: [{ taxableWage: salaries[i], wageTaxWithheld: 0 }],
          },
        }),
      ),
    );
    results.forEach((result, i) =>
      expect((result.structuredContent as Record<string, unknown>)?.result).toEqual(
        calculate(
          parseStrictTaxInputs({
            ...DEFAULT_INPUTS,
            annualStatements: [{ taxableWage: salaries[i], wageTaxWithheld: 0 }],
          }),
        ),
      ),
    );
  });
  it.each(["GET", "DELETE"])("rejects %s /mcp", async (method) => {
    const response = await fetch(`${url}/mcp`, { method });
    expect(response.status).toBe(405);
    expect(response.headers.get("allow")).toBe("POST");
  });
  it.each(["/mcp/", "/mcp?x=1"])("routes %s like /mcp", async (path) => {
    const response = await fetch(`${url}${path}`, { method: "GET" });
    expect(response.status).toBe(405);
    const post = await fetch(`${url}${path}`, { method: "POST", body: "{" });
    expect(post.status).toBe(400);
  });
  it("serves health and rejects unknown routes", async () => {
    expect(await (await fetch(`${url}/healthz`)).json()).toEqual({
      status: "ok",
      version: packageVersion,
      commit: process.env.APP_COMMIT ?? "unknown",
    });
    expect((await fetch(`${url}/unknown`)).status).toBe(404);
  });
  it("bounds bodies and returns JSON-RPC parse errors", async () => {
    expect((await fetch(`${url}/mcp`, { method: "POST", body: "x".repeat(65537) })).status).toBe(
      413,
    );
    const response = await fetch(`${url}/mcp`, { method: "POST", body: "{" });
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      jsonrpc: "2.0",
      id: null,
      error: { code: -32700, message: "Parse error" },
    });
  });
  it("rejects a chunked body before the sender finishes the request", async () => {
    const status = await new Promise<number | undefined>((resolve, reject) => {
      const req = request(`${url}/mcp`, { method: "POST" }, (response) => {
        response.resume();
        resolve(response.statusCode);
        req.end();
      });
      req.on("error", reject);
      req.write("x".repeat(32768));
      req.write("x".repeat(32769));
      // Intentionally do not end: the streaming limit must respond immediately.
    });
    expect(status).toBe(413);
  });
  it("rejects Origin headers with an empty allow-list", async () => {
    const locked = startHttpServer({ port: 0, host: "127.0.0.1", allowedOrigins: [] });
    try {
      await once(locked, "listening");
      const address = locked.address();
      if (!address || typeof address === "string") throw new Error("Missing address");
      const base = `http://127.0.0.1:${address.port}`;
      expect(
        (await fetch(`${base}/healthz`, { headers: { Origin: "https://allowed.example" } })).status,
      ).toBe(403);
      expect((await fetch(`${base}/healthz`)).status).toBe(200);
    } finally {
      locked.closeAllConnections();
      await new Promise<void>((resolve) => locked.close(() => resolve()));
    }
  });
  it("validates origins and leaves content negotiation to the SDK", async () => {
    expect(
      (await fetch(`${url}/healthz`, { headers: { Origin: "https://bad.example" } })).status,
    ).toBe(403);
    expect(
      (await fetch(`${url}/healthz`, { headers: { Origin: "https://allowed.example" } })).status,
    ).toBe(200);
    const request = {
      method: "POST",
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
    };
    expect((await fetch(`${url}/mcp`, request)).status).toBe(406);
    expect(
      (
        await fetch(`${url}/mcp`, {
          ...request,
          headers: { Accept: "application/json, text/event-stream" },
        })
      ).status,
    ).toBe(415);
  });
  it("logs no request inputs or results", async () => {
    const spies = [
      vi.spyOn(console, "log"),
      vi.spyOn(console, "error"),
      vi.spyOn(console, "warn"),
      vi.spyOn(process.stdout, "write"),
      vi.spyOn(process.stderr, "write"),
    ];
    const client = await connect();
    await client.callTool({
      name: "calculate_tax",
      arguments: {
        ...DEFAULT_INPUTS,
        annualStatements: [{ taxableWage: 81234.56, wageTaxWithheld: 0 }],
      },
    });
    await fetch(`${url}/mcp`, { method: "POST", body: "private-invalid-body" });
    for (const spy of spies) expect(spy).not.toHaveBeenCalled();
  });
});

it.skipIf(!existsSync("dist-mcp/http.mjs"))(
  "runs the HTTP bundle without starting stdio",
  async () => {
    const child = spawn(process.execPath, ["dist-mcp/http.mjs"], {
      env: { ...process.env, PORT: "0", HOST: "127.0.0.1" },
      stdio: "pipe",
    });
    let output = "";
    let errors = "";
    child.stdout.on("data", (chunk) => {
      output += String(chunk);
    });
    child.stderr.on("data", (chunk) => {
      errors += String(chunk);
    });
    const exited = once(child, "exit");
    try {
      const [line] = await once(child.stdout, "data");
      const port = String(line).match(/port (\d+)/)?.[1];
      expect(port).toBeDefined();
      child.stdin.write(JSON.stringify({ jsonrpc: "2.0", id: 99, method: "tools/list" }) + "\n");
      const client = new Client({ name: "bundle-test", version: "1" });
      try {
        await client.connect(
          new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${port}/mcp`)),
        );
        expect(client.getServerVersion()?.version).toBe(packageVersion);
        expect((await client.listTools()).tools).toHaveLength(3);
      } finally {
        await client.close();
      }
    } finally {
      child.kill("SIGTERM");
      await exited;
    }
    expect(output).toMatch(/^Bordertax MCP HTTP server listening on port \d+\n$/);
    expect(errors).toBe("");
  },
);

describe("HTTP rate-limit policy", () => {
  it("shares a bucket across MCP aliases, methods and the manifest, but exempts health", async () => {
    const limited = startHttpServer({ port: 0, host: "127.0.0.1", rateLimitPerMinute: 2 });
    await once(limited, "listening");
    const address = limited.address();
    if (!address || typeof address === "string") throw new Error("Missing address");
    const base = `http://127.0.0.1:${address.port}`;
    try {
      expect((await fetch(`${base}/mcp/?x=1`)).status).toBe(405);
      const second = await fetch(`${base}/api/mcp/capabilities`);
      expect(second.status).toBe(200);
      expect(second.headers.get("x-ratelimit-remaining")).toBe("0");
      const blocked = await fetch(`${base}/mcp`, { method: "POST", body: "{" });
      expect(blocked.status).toBe(429);
      expect(Number(blocked.headers.get("retry-after"))).toBeGreaterThan(0);
      expect(blocked.headers.get("cache-control")).toBe("no-store");
      expect((await fetch(`${base}/healthz`)).status).toBe(200);
      // No proxy is configured, so the header cannot open a fresh bucket.
      expect((await fetch(`${base}/mcp`, { headers: { "X-Real-IP": "8.8.8.8" } })).status).toBe(
        429,
      );
    } finally {
      limited.closeAllConnections();
      await new Promise<void>((resolve) => limited.close(() => resolve()));
    }
  });
  it.each([
    ["the configured proxy", "172.30.52.2", true],
    ["another private peer", "172.30.52.3", false],
  ])("handles X-Real-IP from %s (%s)", async (_, peer, trusted) => {
    vi.stubEnv("MCP_RATE_LIMIT_TRUSTED_PROXY_IP", "172.30.52.2");
    const limited = startHttpServer({ port: 0, host: "127.0.0.1", rateLimitPerMinute: 1 });
    // Tests can only connect over loopback, which is never a valid proxy address.
    limited.on("connection", (socket) =>
      Object.defineProperty(socket, "remoteAddress", { value: peer }),
    );
    await once(limited, "listening");
    const address = limited.address();
    if (!address || typeof address === "string") throw new Error("Missing address");
    const status = (forwarded?: string | string[]) =>
      new Promise<number | undefined>((resolve, reject) => {
        const headers = forwarded === undefined ? {} : { "X-Real-IP": forwarded };
        request({ port: address.port, host: "127.0.0.1", path: "/mcp", headers }, (response) => {
          response.resume();
          resolve(response.statusCode);
        })
          .on("error", reject)
          .end();
      });
    try {
      // Exhaust the peer's own bucket, then try to leave it.
      expect(await status()).toBe(405);
      expect(await status(["8.8.8.8", "1.1.1.1"])).toBe(429);
      expect(await status("invalid")).toBe(429);
      expect(await status("8.8.8.8")).toBe(trusted ? 405 : 429);
      expect(await status("8.8.8.8")).toBe(429);
    } finally {
      vi.unstubAllEnvs();
      limited.closeAllConnections();
      await new Promise<void>((resolve) => limited.close(() => resolve()));
    }
  });
  it("rejects a proxy address that is not private at startup", () => {
    expect(() => startHttpServer({ port: 0, trustedProxyIp: "8.8.8.8" })).toThrow(
      "MCP_RATE_LIMIT_TRUSTED_PROXY_IP",
    );
  });
  it("supports an explicit rollout switch", async () => {
    const unlimited = startHttpServer({
      port: 0,
      host: "127.0.0.1",
      rateLimitPerMinute: 1,
      rateLimitEnabled: false,
    });
    await once(unlimited, "listening");
    const address = unlimited.address();
    if (!address || typeof address === "string") throw new Error("Missing address");
    try {
      for (let n = 0; n < 3; n++) {
        const response = await fetch(`http://127.0.0.1:${address.port}/mcp`);
        expect(response.status).toBe(405);
        expect(response.headers.has("x-ratelimit-limit")).toBe(false);
      }
    } finally {
      unlimited.closeAllConnections();
      await new Promise<void>((resolve) => unlimited.close(() => resolve()));
    }
  });
});
