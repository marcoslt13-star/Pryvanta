import { describe, it, expect } from "vitest";
import { portraitCrop } from "./portrait-crop";

describe("portraitCrop", () => {
  it("cuts the sides of a landscape webcam picture", () => {
    expect(portraitCrop(1920, 1080)).toEqual({
      x: 555,
      y: 0,
      width: 810,
      height: 1080,
    });
  });

  it("cuts top and bottom of a narrower one", () => {
    expect(portraitCrop(720, 1280)).toEqual({
      x: 0,
      y: 160,
      width: 720,
      height: 960,
    });
  });
});
