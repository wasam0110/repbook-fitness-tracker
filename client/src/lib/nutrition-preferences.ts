import { z } from "zod";
import { assertActiveOwner } from "@/lib/owner-guard";
import { getSupabaseClient } from "@/lib/supabase";

export const NUTRITION_CONSENT_NOTICE_VERSION = "prelaunch-nutrition-ai-v1";

export const RestrictionCategorySchema = z.enum([
  "dietary_pattern",
  "intolerance",
  "religious",
  "ethical",
  "other",
]);

export const NutritionRestrictionSchema = z.object({
  category: RestrictionCategorySchema,
  label: z.string().trim().min(1).max(120),
});

export const FoodAllergySchema = z.object({
  label: z.string().trim().min(1).max(120),
  avoidCrossContact: z.boolean().default(true),
});

export const NutritionSettingsSchema = z.object({
  aiMealSuggestionsEnabled: z.boolean().default(false),
  restrictions: z.array(NutritionRestrictionSchema).max(50).default([]),
  allergies: z.array(FoodAllergySchema).max(50).default([]),
}).superRefine((settings, context) => {
  const checkDuplicates = (labels: string[], path: "restrictions" | "allergies") => {
    const seen = new Set<string>();
    labels.forEach((label, index) => {
      const key = normalizeNutritionLabel(label);
      if (seen.has(key)) {
        context.addIssue({
          code: "custom",
          path: [path, index, "label"],
          message: "This item is already on your list.",
        });
      }
      seen.add(key);
    });
  };

  checkDuplicates(settings.restrictions.map(item => item.label), "restrictions");
  checkDuplicates(settings.allergies.map(item => item.label), "allergies");
});

export type RestrictionCategory = z.infer<typeof RestrictionCategorySchema>;
export type NutritionRestriction = z.infer<typeof NutritionRestrictionSchema>;
export type FoodAllergy = z.infer<typeof FoodAllergySchema>;
export type NutritionSettings = z.infer<typeof NutritionSettingsSchema>;

export function normalizeNutritionLabel(value: string): string {
  return value.normalize("NFKC").trim().toLocaleLowerCase().replace(/\s+/g, " ");
}

function dbKey(value: string): string {
  return normalizeNutritionLabel(value);
}

async function assertSignedInOwner(expectedUserId: string): Promise<void> {
  const { data, error } = await getSupabaseClient().auth.getUser();
  if (error) throw error;
  assertActiveOwner(expectedUserId, data.user?.id ?? null);
}

export async function loadNutritionSettings(expectedUserId: string): Promise<NutritionSettings> {
  await assertSignedInOwner(expectedUserId);
  const client = getSupabaseClient();
  const [consentResult, restrictionsResult, allergiesResult] = await Promise.all([
    client.from("nutrition_ai_consents")
      .select("ai_meal_suggestions_enabled")
      .eq("user_id", expectedUserId)
      .maybeSingle(),
    client.from("user_dietary_restrictions")
      .select("category,label")
      .eq("user_id", expectedUserId)
      .order("label"),
    client.from("user_food_allergies")
      .select("display_name,avoid_cross_contact")
      .eq("user_id", expectedUserId)
      .order("display_name"),
  ]);

  if (consentResult.error) throw consentResult.error;
  if (restrictionsResult.error) throw restrictionsResult.error;
  if (allergiesResult.error) throw allergiesResult.error;

  await assertSignedInOwner(expectedUserId);
  return NutritionSettingsSchema.parse({
    aiMealSuggestionsEnabled: consentResult.data?.ai_meal_suggestions_enabled ?? false,
    restrictions: (restrictionsResult.data ?? []).map(row => ({
      category: row.category,
      label: row.label,
    })),
    allergies: (allergiesResult.data ?? []).map(row => ({
      label: row.display_name,
      avoidCrossContact: row.avoid_cross_contact,
    })),
  });
}

export async function saveNutritionSettings(
  expectedUserId: string,
  input: NutritionSettings,
): Promise<NutritionSettings> {
  const settings = NutritionSettingsSchema.parse(input);
  await assertSignedInOwner(expectedUserId);

  const { error } = await getSupabaseClient().rpc("save_nutrition_settings", {
    p_ai_meal_suggestions_enabled: settings.aiMealSuggestionsEnabled,
    p_consent_notice_version: settings.aiMealSuggestionsEnabled
      ? NUTRITION_CONSENT_NOTICE_VERSION
      : null,
    p_restrictions: settings.restrictions.map(item => ({
      restriction_key: dbKey(item.label),
      category: item.category,
      label: item.label,
    })),
    p_allergies: settings.allergies.map(item => ({
      allergen_key: dbKey(item.label),
      display_name: item.label,
      avoid_cross_contact: item.avoidCrossContact,
    })),
  });
  if (error) throw error;

  await assertSignedInOwner(expectedUserId);
  return loadNutritionSettings(expectedUserId);
}
