import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Logo } from "./logo";

describe("Logo", () => {
  it('shows the "SGA LOGO" placeholder when no logo has been uploaded', () => {
    render(<Logo />);
    const mark = screen.getByRole("img", { name: "SGA logo" });
    expect(mark.textContent).toBe("SGALOGO");
    expect(mark.hasAttribute("data-placeholder-logo")).toBe(true);
  });

  it("shows the uploaded image when the branding setting has one", () => {
    render(<Logo src="/branding/logo.png" size={40} />);
    const image = screen.getByRole("img", { name: "SGA" });
    expect(image.tagName).toBe("IMG");
    expect(image.getAttribute("src")).toBe("/branding/logo.png");
    expect(image.getAttribute("width")).toBe("40");
  });
});
