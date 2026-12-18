import { describe, expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import HomePage from "@/app/page";

describe("Meterline Day 1 Landing Page", () => {
  it("renders the Meterline brand identity, subtitle, and hero content", () => {
    render(<HomePage />);

    expect(screen.getByText("Meterline")).toBeDefined();
    expect(screen.getByText("LLM Cost Optimizer")).toBeDefined();
    expect(
      screen.getByRole("heading", {
        level: 1,
        name: /cut llm api spend without guessing on quality\./i,
      }),
    ).toBeDefined();
    expect(
      screen.getByText(/model real-world token pricing across leading ai providers/i),
    ).toBeDefined();
  });

  it("renders the placeholder CTA and reveals Day 1 milestone status on click", () => {
    render(<HomePage />);

    const ctaButton = screen.getByRole("button", {
      name: /launch cost optimizer/i,
    });
    expect(ctaButton.getAttribute("aria-expanded")).toBe("false");

    fireEvent.click(ctaButton);

    expect(ctaButton.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByRole("status").textContent).toMatch(
      /scheduled for the next build milestone/i,
    );
  });
});
