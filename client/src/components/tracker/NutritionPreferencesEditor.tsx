import { useEffect, useState, type FormEvent } from "react";
import { LoaderCircle, Plus, Trash2 } from "lucide-react";
import {
  NutritionSettingsSchema,
  loadNutritionSettings,
  saveNutritionSettings,
  type NutritionSettings,
  type RestrictionCategory,
} from "@/lib/nutrition-preferences";

type Props = {
  userId: string | null;
  canEdit: boolean;
};

const CATEGORY_LABELS: Record<RestrictionCategory, string> = {
  dietary_pattern: "Dietary pattern",
  intolerance: "Intolerance",
  religious: "Religious / cultural",
  ethical: "Ethical choice",
  other: "Other restriction",
};

const emptySettings: NutritionSettings = {
  aiMealSuggestionsEnabled: false,
  restrictions: [],
  allergies: [],
};

export default function NutritionPreferencesEditor({ userId, canEdit }: Props) {
  const [settings, setSettings] = useState<NutritionSettings>(emptySettings);
  const [loading, setLoading] = useState(Boolean(userId));
  const [hasLoaded, setHasLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [loadFailed, setLoadFailed] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [restrictionLabel, setRestrictionLabel] = useState("");
  const [restrictionCategory, setRestrictionCategory] = useState<RestrictionCategory>("dietary_pattern");
  const [allergyLabel, setAllergyLabel] = useState("");
  const [avoidCrossContact, setAvoidCrossContact] = useState(true);
  const canChange = canEdit && hasLoaded && !saving;

  function clearFeedback() {
    setError("");
    setStatus("");
  }

  useEffect(() => {
    let active = true;
    setError("");
    setStatus("");
    setSettings(emptySettings);
    setHasLoaded(false);
    setLoadFailed(false);
    if (!userId) {
      setLoading(false);
      return () => { active = false; };
    }

    setLoading(true);
    void loadNutritionSettings(userId).then(value => {
      if (active) {
        setSettings(value);
        setHasLoaded(true);
      }
    }).catch(() => {
      if (active) {
        setLoadFailed(true);
        setError("Nutrition settings could not be loaded. Check your connection and make sure the RepBook nutrition migration has been applied.");
      }
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [userId, loadAttempt]);

  function addRestriction(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    clearFeedback();
    const next = NutritionSettingsSchema.safeParse({
      ...settings,
      restrictions: [...settings.restrictions, { category: restrictionCategory, label: restrictionLabel }],
    });
    if (!next.success) {
      setError(next.error.issues[0]?.message ?? "Check the restriction and try again.");
      return;
    }
    setSettings(next.data);
    setRestrictionLabel("");
  }

  function addAllergy(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    clearFeedback();
    const next = NutritionSettingsSchema.safeParse({
      ...settings,
      allergies: [...settings.allergies, { label: allergyLabel, avoidCrossContact }],
    });
    if (!next.success) {
      setError(next.error.issues[0]?.message ?? "Check the allergen and try again.");
      return;
    }
    setSettings(next.data);
    setAllergyLabel("");
    setAvoidCrossContact(true);
  }

  async function save() {
    clearFeedback();
    if (!userId || !canEdit || !navigator.onLine) {
      setError("Sign in and reconnect to save nutrition settings to your account.");
      return;
    }
    const parsed = NutritionSettingsSchema.safeParse(settings);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Check the nutrition settings and try again.");
      return;
    }

    setSaving(true);
    try {
      const saved = await saveNutritionSettings(userId, parsed.data);
      setSettings(saved);
      setStatus("Nutrition settings saved to your account.");
    } catch (saveError) {
      setError(saveError instanceof Error && saveError.name === "OwnerChangedError"
        ? "Your account changed before this save completed. Reopen settings and try again."
        : "Nutrition settings could not be saved. Check your connection and make sure the RepBook nutrition migration has been applied.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="nutrition-settings" aria-labelledby="nutrition-settings-title">
      <div className="nutrition-settings-heading">
        <div>
          <div className="eyebrow">PRIVATE TO YOUR ACCOUNT</div>
          <h3 id="nutrition-settings-title">Nutrition preferences</h3>
        </div>
      </div>

      {!userId && <p className="nutrition-muted">Sign in to save dietary restrictions and allergy information to your account.</p>}
      {loading ? <p className="nutrition-loading"><LoaderCircle className="spin" size={14} /> Loading saved nutrition settings…</p> : userId && hasLoaded && (
        <>
          <fieldset className="nutrition-consent" disabled={!canChange}>
            <legend>AI privacy choice</legend>
            <label className="nutrition-toggle-row">
              <input
                type="checkbox"
                checked={settings.aiMealSuggestionsEnabled}
                onChange={event => {
                  clearFeedback();
                  setSettings(current => ({ ...current, aiMealSuggestionsEnabled: event.target.checked }));
                }}
              />
              <span>Opt in to future AI meal suggestions using my saved profile and nutrition preferences.</span>
            </label>
            <p>This saves your choice only. RepBook does not currently send profile, restriction, or allergy data to an AI provider. Before AI generation is enabled, the app must show the provider-specific data notice and confirm your choice.</p>
          </fieldset>

          <div className="nutrition-list-section">
            <div className="nutrition-subheading"><strong>Dietary restrictions</strong><span>Preferences and requirements, not allergies</span></div>
            <form className="nutrition-add-form" onSubmit={addRestriction}>
              <label className="nutrition-field"><span>Category</span><select value={restrictionCategory} disabled={!canChange} onChange={event => { clearFeedback(); setRestrictionCategory(event.target.value as RestrictionCategory); }}>
                {Object.entries(CATEGORY_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select></label>
              <label className="nutrition-field nutrition-add-value"><span>Restriction</span><input value={restrictionLabel} maxLength={120} disabled={!canChange} onChange={event => { clearFeedback(); setRestrictionLabel(event.target.value); }} placeholder="e.g. vegetarian, halal, lactose-free" /></label>
              <button className="button button-quiet nutrition-add-button" type="submit" disabled={!canChange || !restrictionLabel.trim()} aria-label="Add dietary restriction"><Plus size={15} /> Add</button>
            </form>
            {settings.restrictions.length > 0 ? <ul className="nutrition-chip-list">{settings.restrictions.map((item, index) => <li key={`${item.category}:${item.label.toLocaleLowerCase()}`}>
              <span><strong>{item.label}</strong><small>{CATEGORY_LABELS[item.category]}</small></span>
              <button className="icon-button small-icon" type="button" disabled={!canChange} onClick={() => { clearFeedback(); setSettings(current => ({ ...current, restrictions: current.restrictions.filter((_, itemIndex) => itemIndex !== index) })); }} aria-label={`Remove ${item.label}`}><Trash2 size={14} /></button>
            </li>)}</ul> : <p className="nutrition-muted">No dietary restrictions saved.</p>}
          </div>

          <div className="nutrition-list-section">
            <div className="nutrition-subheading"><strong>Food allergies</strong><span>Always verify ingredients and cross-contact labels</span></div>
            <form className="nutrition-add-form nutrition-allergy-form" onSubmit={addAllergy}>
              <label className="nutrition-field nutrition-add-value"><span>Allergen</span><input value={allergyLabel} maxLength={120} disabled={!canChange} onChange={event => { clearFeedback(); setAllergyLabel(event.target.value); }} placeholder="e.g. peanuts" /></label>
              <label className="nutrition-cross-contact"><input type="checkbox" checked={avoidCrossContact} disabled={!canChange} onChange={event => { clearFeedback(); setAvoidCrossContact(event.target.checked); }} /><span>Avoid cross-contact</span></label>
              <button className="button button-quiet nutrition-add-button" type="submit" disabled={!canChange || !allergyLabel.trim()} aria-label="Add food allergy"><Plus size={15} /> Add</button>
            </form>
            {settings.allergies.length > 0 ? <ul className="nutrition-chip-list">{settings.allergies.map((item, index) => <li key={item.label.toLocaleLowerCase()}>
              <span><strong>{item.label}</strong><small>{item.avoidCrossContact ? "Avoid cross-contact" : "Cross-contact not specified"}</small></span>
              <button className="icon-button small-icon" type="button" disabled={!canChange} onClick={() => { clearFeedback(); setSettings(current => ({ ...current, allergies: current.allergies.filter((_, itemIndex) => itemIndex !== index) })); }} aria-label={`Remove ${item.label} allergy`}><Trash2 size={14} /></button>
            </li>)}</ul> : <p className="nutrition-muted">No food allergies saved.</p>}
            <p className="nutrition-safety-note">Saved allergy information is not a guarantee that any future meal suggestion is safe. Check product labels and cross-contact details.</p>
          </div>

          {status && <p className="nutrition-status" role="status">{status}</p>}
          {!canEdit && <p className="nutrition-muted">Reconnect to edit or save these account settings.</p>}
          <div className="nutrition-save-row"><button className="button button-primary" type="button" onClick={() => void save()} disabled={!canChange || !userId}>{saving ? <><LoaderCircle className="spin" size={15} /> Saving…</> : "Save nutrition settings"}</button></div>
        </>
      )}
      {error && !loading && <p className="form-error" role="alert">{error}</p>}
      {loadFailed && userId && !loading && <button className="button button-quiet" type="button" onClick={() => { clearFeedback(); setLoadAttempt(attempt => attempt + 1); }}>Retry loading nutrition settings</button>}
    </section>
  );
}
