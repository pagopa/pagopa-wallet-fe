/* eslint-disable functional/immutable-data */
/**
 * Tests for the two-mode NPG SDK loader in useNpgSdk.
 *
 * SRI mode (integrity URL set): fetch the hash, load with `integrity` +
 * `crossorigin="anonymous"`, fail closed on any error (no script, `sdkReady`
 * false, `sdkError` true, `buildSdk` a noop). Legacy mode (integrity URL empty
 * or absent): load the SDK without integrity and never fetch.
 */
import React from "react";
import { act, renderHook, waitFor } from "@testing-library/react";
import { useNpgSdk } from "../useNpgSdk";
import { ErrorReason } from "../../utils/errors/errorReason";

const SDK_URL = "http://localhost/sdk";
const INTEGRITY_URL = "http://localhost/sdk.integrity.json";

jest.mock("../../utils/buildConfig", () => ({
  __esModule: true,
  default: jest.fn()
}));

// eslint-disable-next-line functional/no-let
let mockIntegrityUrl: string | undefined = INTEGRITY_URL;

// Overrides the jest.setup.js config mock so each test can pick the loader mode.
jest.mock("../../config", () => ({
  getConfigOrThrow: () => ({
    WALLET_NPG_SDK_URL: SDK_URL,
    WALLET_NPG_SDK_INTEGRITY_URL: mockIntegrityUrl
  })
}));

const getNpgScript = () =>
  Array.from(document.head.querySelectorAll("script")).find(
    (s) => s.getAttribute("src") === SDK_URL
  ) ?? null;

const getNpgScripts = () =>
  Array.from(document.head.querySelectorAll("script")).filter(
    (s) => s.getAttribute("src") === SDK_URL
  );

const StrictModeWrapper = ({ children }: { children: React.ReactNode }) => (
  <React.StrictMode>{children}</React.StrictMode>
);

const renderUseNpgSdk = () =>
  renderHook(() => useNpgSdk({ onBuildError: jest.fn() }));

describe("useNpgSdk loader (SRI)", () => {
  // eslint-disable-next-line functional/no-let
  let errorSpy: jest.SpyInstance;

  beforeEach(() => {
    document.head.innerHTML = "";
    errorSpy = jest.spyOn(console, "error").mockImplementation(() => undefined);
  });

  afterEach(() => {
    mockIntegrityUrl = INTEGRITY_URL;
    jest.restoreAllMocks();
    delete (global as any).fetch;
  });

  it("loads the SDK with integrity + crossorigin when the hash is fetched", async () => {
    (global as any).fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ integrityHash: "sha384-abc123" })
    });

    renderUseNpgSdk();

    await waitFor(() => expect(getNpgScript()).not.toBeNull());
    const script = getNpgScript();
    expect((global as any).fetch).toHaveBeenCalledWith(INTEGRITY_URL);
    expect(script?.getAttribute("src")).toBe(SDK_URL);
    expect(script?.getAttribute("integrity")).toBe("sha384-abc123");
    expect(script?.getAttribute("crossorigin")).toBe("anonymous");
  });

  it("is not ready until the SDK script fires its load event", async () => {
    (global as any).fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ integrityHash: "sha384-abc123" })
    });

    const { result } = renderUseNpgSdk();

    await waitFor(() => expect(getNpgScript()).not.toBeNull());
    expect(result.current.sdkReady).toBe(false);
    expect(result.current.buildSdk()).toBeUndefined();

    act(() => {
      getNpgScript()?.dispatchEvent(new Event("load"));
    });

    expect(result.current.sdkReady).toBe(true);
    expect(result.current.sdkError).toBe(false);
  });

  it("does not load the SDK when the integrity endpoint returns a non-OK response", async () => {
    (global as any).fetch = jest.fn().mockResolvedValue({
      ok: false,
      status: 503,
      json: async () => ({})
    });

    const { result } = renderUseNpgSdk();

    await waitFor(() => expect(errorSpy).toHaveBeenCalled());
    expect(getNpgScript()).toBeNull();
    expect(result.current.sdkReady).toBe(false);
    expect(result.current.sdkError).toBe(true);
  });

  it("does not load the SDK when the integrity fetch rejects", async () => {
    (global as any).fetch = jest.fn().mockRejectedValue(new Error("network"));

    const { result } = renderUseNpgSdk();

    await waitFor(() => expect(errorSpy).toHaveBeenCalled());
    expect(getNpgScript()).toBeNull();
    expect(result.current.sdkReady).toBe(false);
    expect(result.current.sdkError).toBe(true);
  });

  it("does not load the SDK when the integrity hash is missing from the response", async () => {
    (global as any).fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({})
    });

    const { result } = renderUseNpgSdk();

    await waitFor(() => expect(errorSpy).toHaveBeenCalled());
    expect(getNpgScript()).toBeNull();
    expect(result.current.sdkReady).toBe(false);
    expect(result.current.sdkError).toBe(true);
  });

  it("stays not ready when the SDK script fails to load or fails SRI validation", async () => {
    (global as any).fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ integrityHash: "sha384-abc123" })
    });

    const { result } = renderUseNpgSdk();

    await waitFor(() => expect(getNpgScript()).not.toBeNull());
    act(() => {
      getNpgScript()?.dispatchEvent(new Event("error"));
    });

    expect(result.current.sdkReady).toBe(false);
    expect(result.current.sdkError).toBe(true);
    expect(result.current.buildSdk()).toBeUndefined();
    expect(errorSpy).toHaveBeenCalled();
  });

  it.each([
    ["an empty string", ""],
    ["not configured at all", undefined]
  ])(
    "loads the SDK without integrity when the integrity URL is %s",
    async (_label, integrityUrl) => {
      mockIntegrityUrl = integrityUrl;
      (global as any).fetch = jest.fn();

      const { result } = renderUseNpgSdk();

      await waitFor(() => expect(getNpgScript()).not.toBeNull());
      const script = getNpgScript();
      expect(script?.hasAttribute("integrity")).toBe(false);
      expect(script?.hasAttribute("crossorigin")).toBe(false);
      expect((global as any).fetch).not.toHaveBeenCalled();

      act(() => {
        script?.dispatchEvent(new Event("load"));
      });

      expect(result.current.sdkReady).toBe(true);
    }
  );

  it.each([
    ["SRI", INTEGRITY_URL],
    ["legacy", ""]
  ])(
    "injects the SDK once under StrictMode in %s mode",
    async (_label, integrityUrl) => {
      mockIntegrityUrl = integrityUrl;
      (global as any).fetch = jest.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ integrityHash: "sha384-abc123" })
      });

      renderHook(() => useNpgSdk({ onBuildError: jest.fn() }), {
        wrapper: StrictModeWrapper
      });

      await waitFor(() => expect(getNpgScripts()).toHaveLength(1));
      // let the cancelled run settle: it must not append a second script
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 0));
      });
      expect(getNpgScripts()).toHaveLength(1);
    }
  );

  it("flags sdkError when the legacy SDK script fails to load", async () => {
    mockIntegrityUrl = "";

    const { result } = renderUseNpgSdk();

    await waitFor(() => expect(getNpgScript()).not.toBeNull());
    act(() => {
      getNpgScript()?.dispatchEvent(new Event("error"));
    });

    expect(result.current.sdkReady).toBe(false);
    expect(result.current.sdkError).toBe(true);
  });
});

describe("useNpgSdk onBuildError reasons", () => {
  const mockIntegrityHash = () => {
    (global as any).fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ integrityHash: "sha384-abc123" })
    });
  };

  // let pending promises and effects settle
  const flush = () =>
    act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

  beforeEach(() => {
    document.head.innerHTML = "";
    jest.spyOn(console, "error").mockImplementation(() => undefined);
  });

  afterEach(() => {
    mockIntegrityUrl = INTEGRITY_URL;
    jest.restoreAllMocks();
    delete (global as any).fetch;
    delete (global as any).Build;
  });

  it("reports SDK_LOAD_ERROR once when the integrity fetch fails", async () => {
    (global as any).fetch = jest.fn().mockRejectedValue(new Error("network"));
    const onBuildError = jest.fn();

    renderHook(() => useNpgSdk({ onBuildError }));

    await waitFor(() => expect(onBuildError).toHaveBeenCalled());
    await flush();
    expect(onBuildError).toHaveBeenCalledTimes(1);
    expect(onBuildError).toHaveBeenCalledWith(ErrorReason.SDK_LOAD_ERROR);
  });

  it.each([
    ["SRI", INTEGRITY_URL],
    ["legacy", ""]
  ])(
    "reports SDK_LOAD_ERROR once when the script fails to load in %s mode",
    async (_label, integrityUrl) => {
      mockIntegrityUrl = integrityUrl;
      mockIntegrityHash();
      const onBuildError = jest.fn();

      renderHook(() => useNpgSdk({ onBuildError }));

      await waitFor(() => expect(getNpgScript()).not.toBeNull());
      act(() => {
        getNpgScript()?.dispatchEvent(new Event("error"));
      });
      expect(onBuildError).toHaveBeenCalledTimes(1);
      expect(onBuildError).toHaveBeenCalledWith(ErrorReason.SDK_LOAD_ERROR);
    }
  );

  it("reports SDK_LOAD_ERROR once under StrictMode when the integrity fetch fails", async () => {
    (global as any).fetch = jest.fn().mockRejectedValue(new Error("network"));
    const onBuildError = jest.fn();

    renderHook(() => useNpgSdk({ onBuildError }), {
      wrapper: StrictModeWrapper
    });

    await waitFor(() => expect(onBuildError).toHaveBeenCalled());
    await flush();
    // the cancelled StrictMode run fails too, but must not report
    expect((global as any).fetch).toHaveBeenCalledTimes(2);
    expect(onBuildError).toHaveBeenCalledTimes(1);
    expect(onBuildError).toHaveBeenCalledWith(ErrorReason.SDK_LOAD_ERROR);
  });

  it("does not report after unmount", async () => {
    mockIntegrityHash();
    const onBuildError = jest.fn();

    const { unmount } = renderHook(() => useNpgSdk({ onBuildError }));

    await waitFor(() => expect(getNpgScript()).not.toBeNull());
    unmount();
    getNpgScript()?.dispatchEvent(new Event("error"));
    expect(onBuildError).not.toHaveBeenCalled();
  });

  it("does not report when unmounted while the integrity fetch is pending", async () => {
    // eslint-disable-next-line functional/no-let
    let rejectFetch: ((e: Error) => void) | undefined;
    (global as any).fetch = jest.fn(
      () =>
        new Promise((_resolve, reject) => {
          rejectFetch = reject;
        })
    );
    const onBuildError = jest.fn();

    const { unmount } = renderHook(() => useNpgSdk({ onBuildError }));

    unmount();
    rejectFetch?.(new Error("network"));
    await flush();
    expect(onBuildError).not.toHaveBeenCalled();
  });

  it("reports to the latest onBuildError callback", async () => {
    mockIntegrityHash();
    const firstCallback = jest.fn();
    const latestCallback = jest.fn();

    const { rerender } = renderHook(
      ({ onBuildError }) => useNpgSdk({ onBuildError }),
      { initialProps: { onBuildError: firstCallback } }
    );

    await waitFor(() => expect(getNpgScript()).not.toBeNull());
    rerender({ onBuildError: latestCallback });
    act(() => {
      getNpgScript()?.dispatchEvent(new Event("error"));
    });
    expect(firstCallback).not.toHaveBeenCalled();
    expect(latestCallback).toHaveBeenCalledWith(ErrorReason.SDK_LOAD_ERROR);
  });

  it("reports SDK_BUILD_ERROR when the SDK Build throws", async () => {
    mockIntegrityHash();
    (global as any).Build = jest.fn(() => {
      throw new Error("build failed");
    });
    const onBuildError = jest.fn();

    const { result } = renderHook(() => useNpgSdk({ onBuildError }));

    await waitFor(() => expect(getNpgScript()).not.toBeNull());
    act(() => {
      getNpgScript()?.dispatchEvent(new Event("load"));
    });
    expect(result.current.buildSdk()).toBeUndefined();
    expect(onBuildError).toHaveBeenCalledTimes(1);
    expect(onBuildError).toHaveBeenCalledWith(ErrorReason.SDK_BUILD_ERROR);
  });
});
