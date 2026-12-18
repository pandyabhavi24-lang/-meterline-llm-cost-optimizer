import { describe, expect, it } from "vitest";
import { cn } from "@/lib/utils/cn";

describe("cn utility", () => {
  it("merges conditional classes and resolves Tailwind conflicts", () => {
    const result = cn("px-4 py-2 text-sm", false && "hidden", "px-6 text-base");
    expect(result).toBe("py-2 px-6 text-base");
  });
});
