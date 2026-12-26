// @vitest-environment node
import { describe, expect, it } from "vite-plus/test";
import { clientKey, RequestRateLimiter, trustedProxy } from "../../mcp/rate-limit";

describe("MCP request limits", () => {
  it("bounds requests, separates clients and expires windows", () => {
    let now = 1_000_000;
    const limiter = new RequestRateLimiter(2, 60_000, 2, () => now);
    expect(limiter.take("a").headers["X-RateLimit-Remaining"]).toBe("1");
    expect(limiter.take("a").allowed).toBe(true);
    expect(limiter.take("a")).toMatchObject({
      allowed: false,
      headers: { "Retry-After": "60", "X-RateLimit-Remaining": "0" },
    });
    expect(limiter.take("b").allowed).toBe(true);
    // Capacity fails closed and cannot evict a's exhausted active window.
    expect(limiter.take("c").allowed).toBe(false);
    expect(limiter.take("a").allowed).toBe(false);
    now += 60_001;
    expect(limiter.take("c").allowed).toBe(true);
    expect(limiter.take("a").allowed).toBe(true);
  });
  it("validates configuration", () => {
    for (const value of [0, -1, Number.NaN, 1.5])
      expect(() => new RequestRateLimiter(value)).toThrow("positive integers");
  });
  it("uses the forwarded address only from the configured proxy", () => {
    const proxy = trustedProxy("172.30.52.2");
    expect(clientKey("172.30.52.2", ["1.1.1.1"], proxy)).toBe("1.1.1.1");
    expect(clientKey("::ffff:172.30.52.2", ["::ffff:1.1.1.1"], proxy)).toBe("1.1.1.1");
    expect(clientKey("172.30.52.2", ["1.1.1.1"], trustedProxy("::ffff:172.30.52.2"))).toBe(
      "1.1.1.1",
    );
    expect(clientKey("fd00::2", ["1.1.1.1"], trustedProxy("FD00:0:0::2"))).toBe("1.1.1.1");
    for (const peer of ["172.30.52.3", "10.0.0.1", "127.0.0.1", "8.8.8.8"])
      expect(clientKey(peer, ["1.1.1.1"], proxy)).toBe(peer);
    // The proxy is one exact address, not its IPv6 /64.
    expect(clientKey("fd00::3", ["1.1.1.1"], trustedProxy("fd00::2"))).toBe("fd00:0:0:0::");
    expect(clientKey(undefined, ["1.1.1.1"], proxy)).toBe("unknown");
  });
  it("falls back to the proxy for a missing, repeated or malformed header", () => {
    const proxy = trustedProxy("172.30.52.2");
    for (const forwarded of [
      undefined,
      [],
      [""],
      ["invalid"],
      ["1.1.1.1, 2.2.2.2"],
      ["1.1.1.1:443"],
      ["fe80::1%eth0"],
      ["1.1.1.1", "1.1.1.1"],
    ])
      expect(clientKey("172.30.52.2", forwarded, proxy)).toBe("172.30.52.2");
  });
  it("trusts no forwarded address when no proxy is configured", () => {
    for (const peer of ["172.30.52.2", "127.0.0.1", "8.8.8.8"])
      expect(clientKey(peer, ["1.1.1.1"], trustedProxy(""))).toBe(peer);
  });
  it("accepts only an empty or private proxy address", () => {
    expect(trustedProxy("  ")).toBe("");
    expect(trustedProxy(" 192.168.1.2 ")).toBe("192.168.1.2");
    for (const value of [
      "8.8.8.8",
      "2001:db8::1",
      "127.0.0.1",
      "::1",
      "0.0.0.0",
      "::",
      "caddy",
      "172.30.52.0/24",
      "172.30.52.2,172.30.52.3",
      "fd00::2%eth0",
    ])
      expect(() => trustedProxy(value), value).toThrow("MCP_RATE_LIMIT_TRUSTED_PROXY_IP");
  });
  it("groups IPv6 subscribers and mapped IPv4 consistently", () => {
    expect(clientKey("2001:db8:1:2::1", undefined, "")).toBe(
      clientKey("2001:db8:1:2::ffff", undefined, ""),
    );
    expect(clientKey("::ffff:8.8.8.8", undefined, "")).toBe("8.8.8.8");
    expect(clientKey("fd00::2", ["2001:db8:1:3::1"], "fd00::2")).not.toBe(
      clientKey("fd00::2", ["2001:db8:1:2::1"], "fd00::2"),
    );
    expect(clientKey("fd00::2", ["2001:db8:1:2::1"], "fd00::2")).toBe(
      clientKey("fd00::2", ["2001:db8:1:2::ffff"], "fd00::2"),
    );
  });
});
