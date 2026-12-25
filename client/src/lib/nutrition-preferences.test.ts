import { describe, expect, it } from "vitest";
import {
  FoodAllergySchema,
  NutritionSettingsSchema,
  normalizeNutritionLabel,
} from "./nutrition-preferences";

describe("nutrition preference validation", () => {
  it("defaults consent to off and both lists to empty", () => {
    expect(NutritionSettingsSchema.parse({})).toEqual({
      aiMealSuggestionsEnabled: false,
      restrictions: [],
      allergies: [],
    });
  });

  it("normalizes labels for duplicate detection without losing the display label", () => {
    expect(normalizeNutritionLabel("  Gluten   Free ")).toBe("gluten free");
    const parsed = NutritionSettingsSchema.safeParse({
      aiMealSuggestionsEnabled: false,
      restrictions: [{ category: "dietary_pattern", label: "  Gluten free  " }],
      allergies: [],
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.data.restrictions[0]?.label).toBe("Gluten free");
  });

  it("normalizes Unicode compatibility forms while retaining accents and punctuation", () => {
    expect(normalizeNutritionLabel("  ＰＥＡＮＵＴＳ\t&\tＳＯＹ! ")).toBe("peanuts & soy!");
    expect(normalizeNutritionLabel(" Crème-brûlée / dairy-free! ")).toBe("crème-brûlée / dairy-free!");
    const parsed = NutritionSettingsSchema.safeParse({
      restrictions: [
        { category: "other", label: "Ｇｌｕｔｅｎ-free" },
        { category: "other", label: "gluten-free" },
      ],
      allergies: [],
    });
    expect(parsed.success).toBe(false);
  });

  it("rejects duplicate restrictions regardless of case and spacing", () => {
    const parsed = NutritionSettingsSchema.safeParse({
      aiMealSuggestionsEnabled: false,
      restrictions: [
        { category: "dietary_pattern", label: "Vegan" },
        { category: "other", label: " vegan " },
      ],
      allergies: [],
    });
    expect(parsed.success).toBe(false);
  });

  it("rejects an empty restriction and unknown restriction category", () => {
    expect(NutritionSettingsSchema.safeParse({
      restrictions: [{ category: "religious", label: "  " }],
      allergies: [],
    }).success).toBe(false);
    expect(NutritionSettingsSchema.safeParse({
      restrictions: [{ category: "medical_diagnosis", label: "Low sodium" }],
      allergies: [],
    }).success).toBe(false);
  });

  it("defaults cross-contact avoidance to true for an allergy", () => {
    expect(FoodAllergySchema.parse({ label: "Peanuts" })).toEqual({
      label: "Peanuts",
      avoidCrossContact: true,
    });
  });

  it("rejects duplicate allergy labels and overlong entries", () => {
    expect(NutritionSettingsSchema.safeParse({
      restrictions: [],
      allergies: [
        { label: "Milk", avoidCrossContact: true },
        { label: " milk ", avoidCrossContact: false },
      ],
    }).success).toBe(false);
    expect(FoodAllergySchema.safeParse({ label: "x".repeat(121) }).success).toBe(false);
  });

  it("accepts the 120-character boundary and rejects very long restriction and allergy labels", () => {
    const boundaryLabel = "x".repeat(120);
    expect(NutritionSettingsSchema.safeParse({
      restrictions: [{ category: "other", label: boundaryLabel }],
      allergies: [{ label: boundaryLabel }],
    }).success).toBe(true);

    const extremelyLongLabel = "x".repeat(10_000);
    expect(NutritionSettingsSchema.safeParse({
      restrictions: [{ category: "other", label: extremelyLongLabel }],
      allergies: [],
    }).success).toBe(false);
    expect(FoodAllergySchema.safeParse({ label: extremelyLongLabel }).success).toBe(false);
  });

  it("limits each list to 50 entries to match the database RPC", () => {
    const restrictions = Array.from({ length: 51 }, (_, index) => ({
      category: "other",
      label: `restriction ${index}`,
    }));
    const allergies = Array.from({ length: 51 }, (_, index) => ({
      label: `allergen ${index}`,
      avoidCrossContact: true,
    }));
    expect(NutritionSettingsSchema.safeParse({ restrictions, allergies }).success).toBe(false);
  });
});
