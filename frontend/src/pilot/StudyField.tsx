import { useId, type ComponentProps } from "react";
import { Field } from "../components/ui";
import { translateFaculty, useI18n } from "../i18n";

const faculties = [
  ["Công nghệ thông tin", "CNTT"],
  ["Khoa học máy tính", "KHMT"],
  ["Kỹ thuật phần mềm", "KTPM"],
  ["Hệ thống thông tin", "HTTT"],
  ["Kỹ thuật máy tính", "KTMT"],
  ["Mạng máy tính và Truyền thông", "MMTT"],
  ["Khoa học dữ liệu", "KHDL"],
  ["An toàn thông tin", "ATTT"],
  ["Thương mại điện tử", "TMĐT"],
  ["Kinh tế"],
  ["Truyền thông"],
  ["Thiết kế"],
  ["Ngoại ngữ"],
];

const currentYear = new Date().getFullYear();
const years = Array.from({ length: 10 }, (_, i) => String(currentYear - i));

// Suggestions keep each school's own department names and cohort schemes usable.
export function StudyField({
  kind,
  ...props
}: ComponentProps<typeof Field> & { kind: "faculty" | "cohort" }) {
  const id = useId();
  const { locale } = useI18n();
  return (
    <>
      <Field list={id} maxLength={kind === "faculty" ? 100 : 50} {...props} />
      <datalist id={id}>
        {kind === "faculty"
          ? faculties.map(([name, code]) => (
              <option
                key={name}
                value={translateFaculty(name, locale)}
                label={code}
              />
            ))
          : years.map((year) => <option key={year} value={year} />)}
      </datalist>
    </>
  );
}
