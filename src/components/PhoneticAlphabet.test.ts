import { describe, expect, it } from "vitest";
import { ALPHABET, DIGITS, spell } from "./PhoneticAlphabet";

describe("alfabeto aeronáutico", () => {
  it("tiene las 26 letras y las 10 cifras, en orden", () => {
    expect(ALPHABET.map(([l]) => l).join("")).toBe("ABCDEFGHIJKLMNOPQRSTUVWXYZ");
    expect(DIGITS.map(([d]) => d).join("")).toBe("0123456789");
    expect(ALPHABET.find(([l]) => l === "A")?.[1]).toBe("Alfa"); // con f, como la OACI
    expect(ALPHABET.find(([l]) => l === "J")?.[1]).toBe("Juliett");
  });
  it("deletrea matrículas e indicativos", () => {
    expect(spell("EC-XYZ")).toBe("Echo Charlie – X-ray Yankee Zulu");
    expect(spell("lecu 27")).toBe("Lima Echo Charlie Uniform – Two Seven");
    expect(spell("Ñandú!")).toBe("November Alfa November Delta Uniform");
    expect(spell("  ")).toBe("");
  });
});
