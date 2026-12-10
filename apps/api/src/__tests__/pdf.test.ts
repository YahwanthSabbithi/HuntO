import { describe, expect, it } from "@jest/globals";
import { textToPdf } from "../pdf";

describe("text pdf", () => {
  it("builds a pdf containing the resume text", () => {
    const pdf = textToPdf("Ada Lovelace\nTypeScript engineer");
    const text = pdf.toString("utf8");
    expect(text.startsWith("%PDF-1.4")).toBe(true);
    expect(text).toContain("Ada Lovelace");
    expect(text).toContain("%%EOF");
  });
});
