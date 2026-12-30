import { useState, type FormEvent } from "react";
import { useDemo } from "../../app/DemoProvider";
import { translateFaculty, translateGender, useI18n } from "../../i18n";
import { cohorts, defaultPreferences, faculties } from "../../mocks/data";
import { Button, Field, Modal, SelectField } from "../../components/ui";
import { preferencesSchema } from "../../services/models";

export default function Filters({ onClose }: { onClose: () => void }) {
  const { locale, t } = useI18n();
  const { state, update, notify } = useDemo();
  const [draft, setDraft] = useState({ ...state.profile.preferences });
  const [error, setError] = useState("");

  function submit(event: FormEvent) {
    event.preventDefault();
    const result = preferencesSchema.safeParse(draft);
    if (!result.success) {
      setError(t("demo.ageRangeError"));
      return;
    }
    update((s) => ({
      ...s,
      profile: { ...s.profile, preferences: result.data },
    }));
    notify(t("demo.filtersApplied"));
    onClose();
  }

  return (
    <Modal title={t("discovery.filterModalTitle")} onClose={onClose}>
      <form noValidate onSubmit={submit}>
        <div className="form-grid">
          <Field
            label={t("discovery.minAge")}
            type="number"
            min={18}
            max={100}
            value={draft.minAge}
            onChange={(e) =>
              setDraft({ ...draft, minAge: Number(e.target.value) })
            }
          />
          <Field
            label={t("discovery.maxAge")}
            type="number"
            min={18}
            max={100}
            value={draft.maxAge}
            onChange={(e) =>
              setDraft({ ...draft, maxAge: Number(e.target.value) })
            }
          />
        </div>
        <SelectField
          label={t("discovery.preferredGender")}
          value={draft.preferredGender}
          onChange={(e) =>
            setDraft({ ...draft, preferredGender: e.target.value })
          }
        >
          <option value="">{t("common.all")}</option>
          <option value="Nam">{translateGender("Nam", locale)}</option>
          <option value="Nữ">{translateGender("Nữ", locale)}</option>
          <option value="Khác">{translateGender("Khác", locale)}</option>
        </SelectField>
        <SelectField
          label={t("discovery.preferredFaculty")}
          value={draft.preferredFaculty}
          onChange={(e) =>
            setDraft({ ...draft, preferredFaculty: e.target.value })
          }
        >
          <option value="">{t("demo.allFaculties")}</option>
          {faculties.map((item) => (
            <option key={item} value={item}>
              {translateFaculty(item, locale)}
            </option>
          ))}
        </SelectField>
        <SelectField
          label={t("discovery.preferredCohort")}
          value={draft.preferredCohort ?? ""}
          onChange={(e) =>
            setDraft({ ...draft, preferredCohort: e.target.value })
          }
        >
          <option value="">{t("common.all")}</option>
          {cohorts.map((year) => (
            <option key={year} value={year}>
              {year}
            </option>
          ))}
        </SelectField>
        <label className="checkbox-row">
          <input
            type="checkbox"
            checked={draft.verifiedOnly}
            onChange={(e) =>
              setDraft({ ...draft, verifiedOnly: e.target.checked })
            }
          />
          {t("discovery.verifiedOnly")}
        </label>
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        <div className="modal-actions">
          <Button
            variant="secondary"
            onClick={() => {
              setDraft({ ...defaultPreferences });
              setError("");
            }}
          >
            {t("demo.setDefault")}
          </Button>
          <Button type="submit">{t("discovery.applyFilters")}</Button>
        </div>
      </form>
    </Modal>
  );
}
