import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import HomePage from "@/app/page";

describe("Meterline Landing Page", () => {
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

  it("links the hero CTA and header navigation to /calculator", () => {
    render(<HomePage />);

    const ctaLink = screen.getByRole("link", {
      name: /launch cost optimizer/i,
    });
    expect(ctaLink.getAttribute("href")).toBe("/calculator");

    const headerLink = screen.getByRole("link", {
      name: /^calculator$/i,
    });
    expect(headerLink.getAttribute("href")).toBe("/calculator");
  });
});
