import { useState, type CSSProperties, type FormEvent } from "react";
import { useDemo } from "../../app/DemoProvider";
import {
  COHORTS,
  defaultPreferences,
  faculties,
  GPS_DISTANCE_STEPS,
  INTEREST_FILTER_GROUPS,
} from "../../mocks/data";
import {
  Button,
  Field,
  Modal,
  SegmentedControl,
  SelectField,
  StatusBadge,
  Tags,
} from "../../components/ui";
import { formatRoundedDistance } from "../../services/discovery";
import { preferencesSchema, type Preferences } from "../../services/models";
import "./DiscoveryPage.css";

function normalizeDraft(prefs: Preferences): Preferences {
  return {
    ...defaultPreferences,
    ...prefs,
    verifiedOnly: false,
    preferredCohort: prefs.preferredCohort ?? "",
    preferredInterests: [...(prefs.preferredInterests ?? [])],
    maxDistanceKm: prefs.maxDistanceKm ?? 10,
  };
}

export default function Filters({ onClose }: { onClose: () => void }) {
  const { state, update, notify } = useDemo();
  const [draft, setDraft] = useState<Preferences>(() =>
    normalizeDraft(state.profile.preferences),
  );
  const [error, setError] = useState("");

  const maxDistance = draft.maxDistanceKm ?? 10;
  const stepIdx = Math.max(
    0,
    GPS_DISTANCE_STEPS.findIndex((km) => km >= maxDistance),
  );
  const activeStep = GPS_DISTANCE_STEPS[stepIdx] ?? 20;
  const sliderProgress =
    (stepIdx / Math.max(1, GPS_DISTANCE_STEPS.length - 1)) * 100;

  function toggleInterest(label: string) {
    const current = draft.preferredInterests ?? [];
    const next = current.includes(label)
      ? current.filter((item) => item !== label)
      : [...current, label];
    setDraft({ ...draft, preferredInterests: next });
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    const result = preferencesSchema.safeParse({
      ...draft,
      verifiedOnly: false,
    });
    if (!result.success) {
      setError(
        "Chọn độ tuổi từ 18 đến 100. Tuổi tối thiểu không được lớn hơn tối đa.",
      );
      return;
    }
    update((s) => ({
      ...s,
      profile: { ...s.profile, preferences: result.data },
    }));
    notify("Đã áp dụng bộ lọc khám phá.");
    onClose();
  }

  return (
    <Modal title="Gặp người hợp với bạn" size="lg" onClose={onClose}>
      <p className="filter-description">
        Ưu tiên của bạn giúp những gợi ý trở nên phù hợp hơn.
      </p>
      <form noValidate onSubmit={submit}>
        <div className="filters-grid">
          <div className="filters-col">
            <div className="filter-section">
              <div className="filter-section-header">
                <span className="filter-section-label">Độ tuổi</span>
                <span className="filter-range-value">
                  {draft.minAge} - {draft.maxAge} tuổi
                </span>
              </div>
              <div className="form-grid">
                <Field
                  label="Tuổi tối thiểu"
                  type="number"
                  min={18}
                  max={100}
                  value={draft.minAge}
                  onChange={(e) =>
                    setDraft({ ...draft, minAge: Number(e.target.value) })
                  }
                />
                <Field
                  label="Tuổi tối đa"
                  type="number"
                  min={18}
                  max={100}
                  value={draft.maxAge}
                  onChange={(e) =>
                    setDraft({ ...draft, maxAge: Number(e.target.value) })
                  }
                />
              </div>
            </div>

            <SegmentedControl
              label="Giới tính muốn gặp"
              options={[
                { value: "Nam", label: "Nam" },
                { value: "Nữ", label: "Nữ" },
                { value: "", label: "Tất cả" },
              ]}
              value={draft.preferredGender}
              onChange={(preferredGender) =>
                setDraft({ ...draft, preferredGender })
              }
            />

            <SelectField
              label="Khoa muốn gặp"
              value={draft.preferredFaculty}
              onChange={(e) =>
                setDraft({ ...draft, preferredFaculty: e.target.value })
              }
            >
              <option value="">Tất cả các khoa</option>
              {faculties.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </SelectField>

            <SelectField
              label="Khóa học"
              value={draft.preferredCohort ?? ""}
              onChange={(e) =>
                setDraft({ ...draft, preferredCohort: e.target.value })
              }
            >
              <option value="">Tất cả khóa học</option>
              {COHORTS.map((cohort) => (
                <option key={cohort} value={cohort}>
                  Khóa {cohort}
                </option>
              ))}
            </SelectField>
          </div>

          <div className="filters-col">
            <div className="filter-section">
              <div className="filter-section-header">
                <label className="filter-section-label" htmlFor="gps-radius-slider">
                  Bán kính GPS
                </label>
                <span className="filter-range-value">
                  {formatRoundedDistance(activeStep)}
                </span>
              </div>
              <input
                id="gps-radius-slider"
                type="range"
                className="range-slider"
                min={0}
                max={GPS_DISTANCE_STEPS.length - 1}
                step={1}
                value={stepIdx}
                aria-valuetext={formatRoundedDistance(activeStep)}
                style={{ "--range-progress": `${sliderProgress}%` } as CSSProperties}
                onChange={(e) => {
                  const km = GPS_DISTANCE_STEPS[Number(e.target.value)] ?? 10;
                  setDraft({ ...draft, maxDistanceKm: km });
                }}
              />
              <div className="gps-pills" role="group" aria-label="Mức khoảng cách GPS">
                {GPS_DISTANCE_STEPS.map((km) => {
                  const isSelected = activeStep === km;
                  const label = `Dưới ${km} km`;
                  return (
                    <button
                      key={km}
                      type="button"
                      aria-pressed={isSelected}
                      className={`tag tag-selectable ${isSelected ? "selected" : ""}`.trim()}
                      onClick={() => setDraft({ ...draft, maxDistanceKm: km })}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
              <div className="gps-status-row">
                <StatusBadge status="active" label="Đã bật định vị GPS" />
                <span className="filter-hint">Ước lượng theo GPS</span>
              </div>
            </div>

            <div className="filter-section">
              <span className="filter-section-label">Sở thích</span>
              <span className="filter-hint">
                Chọn một hoặc nhiều sở thích để tìm người đồng điệu.
              </span>
              <Tags
                variant="selectable"
                items={INTEREST_FILTER_GROUPS.map((group) => group.label)}
                selected={draft.preferredInterests ?? []}
                onToggle={toggleInterest}
              />
            </div>
          </div>
        </div>

        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        <div className="modal-actions">
          <Button
            type="button"
            variant="secondary"
            onClick={() => {
              setDraft(normalizeDraft(defaultPreferences));
              setError("");
            }}
          >
            Đặt mặc định
          </Button>
          <Button type="submit">Áp dụng bộ lọc</Button>
        </div>
      </form>
    </Modal>
  );
}
