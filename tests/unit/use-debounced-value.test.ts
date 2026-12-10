// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { useDebouncedValue } from "@/hooks/use-debounced-value";

describe("useDebouncedValue", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("returns the initial value immediately, without waiting", () => {
    vi.useFakeTimers();
    const { result } = renderHook(({ value }) => useDebouncedValue(value, 200), {
      initialProps: { value: "bb" },
    });
    expect(result.current).toBe("bb");
  });

  it("settles only after the quiet period has elapsed", () => {
    vi.useFakeTimers();
    const { result, rerender } = renderHook(({ value }) => useDebouncedValue(value, 200), {
      initialProps: { value: "b" },
    });

    rerender({ value: "bb" });
    expect(result.current).toBe("b");

    act(() => {
      vi.advanceTimersByTime(199);
    });
    expect(result.current).toBe("b");

    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(result.current).toBe("bb");
  });

  it("resets the timer on rapid changes so intermediates never settle", () => {
    vi.useFakeTimers();
    const { result, rerender } = renderHook(({ value }) => useDebouncedValue(value, 200), {
      initialProps: { value: "b" },
    });

    rerender({ value: "bb" });
    act(() => {
      vi.advanceTimersByTime(100);
    });
    rerender({ value: "bbc" });
    act(() => {
      vi.advanceTimersByTime(199);
    });
    expect(result.current).toBe("b");

    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(result.current).toBe("bbc");
  });

  it("clears the pending timer on unmount instead of updating after it", () => {
    vi.useFakeTimers();
    const { result, rerender, unmount } = renderHook(({ value }) => useDebouncedValue(value, 200), {
      initialProps: { value: "b" },
    });

    rerender({ value: "bb" });
    unmount();
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(result.current).toBe("b");
  });
});
