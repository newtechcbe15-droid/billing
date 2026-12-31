import { describe, it, expect } from "vitest";
import { detectReplacedPart } from "./spareParts";

describe("detectReplacedPart", () => {
  it("detects valid spare part keywords accurately", () => {
    expect(detectReplacedPart("Display broken")).toBe("Display");
    expect(detectReplacedPart("Touch glass cracked")).toBe("Display");
    expect(detectReplacedPart("Battery draining fast")).toBe("Battery");
    expect(detectReplacedPart("Charging port loose")).toBe("CC");
    expect(detectReplacedPart("CC board issue")).toBe("CC");
    expect(detectReplacedPart("Rear camera blurry")).toBe("Camera");
    expect(detectReplacedPart("Ringer speaker distorted")).toBe("Speaker");
    expect(detectReplacedPart("Power IC short")).toBe("IC");
    expect(detectReplacedPart("Waterlock (Display, CC)")).toBe("Display");
  });

  it("does not trigger false positives on substrings containing cc or ic", () => {
    expect(detectReplacedPart("Mic not working")).toBeNull();
    expect(detectReplacedPart("Diagnostic check only")).toBeNull();
    expect(detectReplacedPart("Accident damage back panel")).toBeNull();
    expect(detectReplacedPart("Account locked")).toBeNull();
    expect(detectReplacedPart("Physical button stuck")).toBeNull();
  });
});
