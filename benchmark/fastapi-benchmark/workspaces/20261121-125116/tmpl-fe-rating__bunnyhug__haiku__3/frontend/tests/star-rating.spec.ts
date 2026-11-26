import { expect, test } from "@playwright/test"
import { clampRating, nextRatingForKey } from "../src/lib/star-rating"

test.describe("clampRating", () => {
  test("keeps in-range integers unchanged", () => {
    expect(clampRating(3, 5)).toBe(3)
  })

  test("clamps below 0 and above max", () => {
    expect(clampRating(-2, 5)).toBe(0)
    expect(clampRating(9, 5)).toBe(5)
  })

  test("treats NaN as unrated", () => {
    expect(clampRating(Number.NaN, 5)).toBe(0)
  })

  test("rounds fractions to the nearest star", () => {
    expect(clampRating(2.4, 5)).toBe(2)
    expect(clampRating(2.6, 5)).toBe(3)
  })
})

test.describe("nextRatingForKey", () => {
  test("arrow keys step by one", () => {
    expect(nextRatingForKey(3, "ArrowRight", 5)).toBe(4)
    expect(nextRatingForKey(3, "ArrowUp", 5)).toBe(4)
    expect(nextRatingForKey(3, "ArrowLeft", 5)).toBe(2)
    expect(nextRatingForKey(3, "ArrowDown", 5)).toBe(2)
  })

  test("never exceeds max", () => {
    expect(nextRatingForKey(5, "ArrowRight", 5)).toBe(5)
  })

  test("never drops below 1 once rated", () => {
    expect(nextRatingForKey(1, "ArrowLeft", 5)).toBe(1)
  })

  test("from unrated, arrows select a star", () => {
    expect(nextRatingForKey(0, "ArrowRight", 5)).toBe(1)
    expect(nextRatingForKey(0, "ArrowLeft", 5)).toBe(1)
  })

  test("Home and End select first and last star", () => {
    expect(nextRatingForKey(4, "Home", 5)).toBe(1)
    expect(nextRatingForKey(2, "End", 5)).toBe(5)
  })

  test("returns null for unrelated keys", () => {
    expect(nextRatingForKey(3, "a", 5)).toBeNull()
    expect(nextRatingForKey(3, "Enter", 5)).toBeNull()
  })
})
