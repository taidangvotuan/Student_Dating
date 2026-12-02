import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  Download,
  FileSpreadsheet,
  FileText,
  Heart,
  MessageSquare,
  RotateCcw,
  ShieldAlert,
  Users,
} from "lucide-react";
import {
  Button,
  KPICard,
  Modal,
  SelectField,
  StatusBadge,
} from "../../components/ui";
import {
  ADMIN_ACCOUNT_STATUS_FILTERS,
  ADMIN_CLASSES,
  ADMIN_COHORTS,
  ADMIN_FACULTIES,
  ADMIN_TIME_RANGES,
  type AdminTimeRangeId,
} from "../../mocks/adminData";
import { useAdmin } from "./AdminContext";
import {
  DEFAULT_DASHBOARD_FILTERS,
  buildDashboardCsv,
  computeDashboardSnapshot,
  maskEmail,
  type AdminDashboardFilters,
} from "./adminLogic";
import "./AdminDashboardPage.css";

type MatchTab = "faculty" | "cohort" | "interest";

function buildPolylinePoints(
  values: number[],
  maxValue: number,
  width: number,
  height: number,
  padLeft = 40,
  padRight = 16,
  padTop = 14,
  padBottom = 28,
): { points: string; coords: Array<{ x: number; y: number; value: number }> } {
  const innerW = width - padLeft - padRight;
  const innerH = height - padTop - padBottom;
  const safeMax = Math.max(1, maxValue);
  const coords = values.map((value, idx) => {
    const x =
      values.length <= 1
        ? padLeft + innerW / 2
        : padLeft + (idx / (values.length - 1)) * innerW;
    const y = padTop + innerH - (value / safeMax) * innerH;
    return { x: Number(x.toFixed(1)), y: Number(y.toFixed(1)), value };
  });
  return {
    points: coords.map((c) => `${c.x},${c.y}`).join(" "),
    coords,
  };
}

export default function AdminDashboardPage() {
  const { logReportExport } = useAdmin();
  const [filters, setFilters] = useState<AdminDashboardFilters>(
    DEFAULT_DASHBOARD_FILTERS,
  );
  const [matchTab, setMatchTab] = useState<MatchTab>("faculty");
  const [exportOpen, setExportOpen] = useState(false);
  const [exportFormat, setExportFormat] = useState<"CSV" | "PDF">("CSV");

  const snapshot = useMemo(
    () => computeDashboardSnapshot(filters),
    [filters],
  );

  const isFiltered =
    filters.timeRange !== DEFAULT_DASHBOARD_FILTERS.timeRange ||
    filters.faculty !== DEFAULT_DASHBOARD_FILTERS.faculty ||
    filters.className !== DEFAULT_DASHBOARD_FILTERS.className ||
    filters.cohort !== DEFAULT_DASHBOARD_FILTERS.cohort ||
    filters.accountStatus !== DEFAULT_DASHBOARD_FILTERS.accountStatus;

  const regMax = useMemo(() => {
    const peak = Math.max(
      ...snapshot.series.map((p) => Math.max(p.registrations, p.verified)),
      10,
    );
    return Math.ceil(peak / 50) * 50;
  }, [snapshot.series]);

  const likesMax = useMemo(() => {
    const peak = Math.max(
      ...snapshot.series.map((p) => Math.max(p.likes, p.matches)),
      10,
    );
    return Math.ceil(peak / 500) * 500;
  }, [snapshot.series]);

  const chartW = 620;
  const chartH = 190;

  const regLine = buildPolylinePoints(
    snapshot.series.map((p) => p.registrations),
    regMax,
    chartW,
    chartH,
  );
  const verifyLine = buildPolylinePoints(
    snapshot.series.map((p) => p.verified),
    regMax,
    chartW,
    chartH,
  );

  const likesLine = buildPolylinePoints(
    snapshot.series.map((p) => p.likes),
    likesMax,
    chartW,
    chartH,
  );
  const matchesLine = buildPolylinePoints(
    snapshot.series.map((p) => p.matches),
    likesMax,
    chartW,
    chartH,
  );

  const matchRows =
    matchTab === "faculty"
      ? snapshot.matchByFaculty
      : matchTab === "cohort"
        ? snapshot.matchByCohort
        : snapshot.matchByInterestGroup;

  const topInterestMax = Math.max(
    ...snapshot.topInterests.map((item) => item.count),
    1,
  );

  const donutRadius = 54;
  const donutCircumference = 2 * Math.PI * donutRadius;
  const donutSegments = useMemo(() => {
    const total = Math.max(1, snapshot.totalViolations);
    return snapshot.violations.reduce<
      Array<
        (typeof snapshot.violations)[number] & {
          dasharray: string;
          dashoffset: string;
          endOffset: number;
        }
      >
    >((acc, item) => {
      const prevOffset = acc.length > 0 ? acc[acc.length - 1].endOffset : 0;
      const length = (item.total / total) * donutCircumference;
      acc.push({
        ...item,
        dasharray: `${length.toFixed(1)} ${(donutCircumference - length).toFixed(1)}`,
        dashoffset: (-prevOffset).toFixed(1),
        endOffset: prevOffset + length,
      });
      return acc;
    }, []);
  }, [snapshot, donutCircumference]);

  const handleExportConfirm = () => {
    const filterSummary = `${snapshot.rangeLabel} · ${filters.faculty} · ${filters.cohort}`;
    if (exportFormat === "CSV") {
      const csv = buildDashboardCsv(snapshot, filters);
      const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `campusdate-bao-cao-${filters.timeRange}.csv`;
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
      URL.revokeObjectURL(url);
    } else {
      const summaryText = [
        "CAMPUSDATE ADMIN — BÁO CÁO THỐNG KÊ (DEMO PDF)",
        `Khoảng thời gian: ${snapshot.rangeLabel} (${snapshot.rangeSpan})`,
        `Bộ lọc: ${filters.faculty} | ${filters.className} | ${filters.cohort} | ${filters.accountStatus}`,
        `Tổng SV xác thực: ${snapshot.kpis.verifiedStudents.toLocaleString("vi-VN")}`,
        `Tỷ lệ ghép đôi: ${snapshot.kpis.matchRate}%`,
        `Phòng chat hoạt động: ${snapshot.kpis.activeChats.toLocaleString("vi-VN")}`,
        `Báo cáo vi phạm mới: ${snapshot.kpis.newReports} (${snapshot.kpis.reportsTrend})`,
      ].join("\n");
      const blob = new Blob([summaryText], { type: "application/pdf" });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `campusdate-bao-cao-${filters.timeRange}.pdf`;
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
      URL.revokeObjectURL(url);
    }
    logReportExport(exportFormat, filterSummary);
    setExportOpen(false);
  };

  return (
    <div className="admin-dashboard">
      <div className="admin-page-header">
        <div>
          <h1>Dashboard báo cáo thống kê</h1>
          <p className="admin-page-subtitle">
            Theo dõi tăng trưởng xác thực sinh viên, tương tác ghép đôi và an
            toàn cộng đồng.
          </p>
        </div>
        <div className="admin-header-actions">
          {isFiltered && (
            <Button
              variant="secondary"
              size="md"
              leftIcon={<RotateCcw size={16} />}
              onClick={() => setFilters(DEFAULT_DASHBOARD_FILTERS)}
            >
              Đặt lại bộ lọc
            </Button>
          )}
          <Button
            variant="adminPrimary"
            size="md"
            leftIcon={<Download size={16} />}
            onClick={() => setExportOpen(true)}
          >
            Xuất báo cáo
          </Button>
        </div>
      </div>

      {/* Filter Bar */}
      <section
        className="admin-filter-bar"
        aria-label="Bộ lọc báo cáo thống kê"
      >
        <SelectField
          label="Khoảng thời gian / Học kỳ"
          value={filters.timeRange}
          onChange={(e) =>
            setFilters((prev) => ({
              ...prev,
              timeRange: e.target.value as AdminTimeRangeId,
            }))
          }
        >
          {ADMIN_TIME_RANGES.map((item) => (
            <option key={item.id} value={item.id}>
              {item.label}
            </option>
          ))}
        </SelectField>

        <SelectField
          label="Khoa"
          value={filters.faculty}
          onChange={(e) =>
            setFilters((prev) => ({ ...prev, faculty: e.target.value }))
          }
        >
          {ADMIN_FACULTIES.map((fac) => (
            <option key={fac} value={fac}>
              {fac}
            </option>
          ))}
        </SelectField>

        <SelectField
          label="Lớp"
          value={filters.className}
          onChange={(e) =>
            setFilters((prev) => ({ ...prev, className: e.target.value }))
          }
        >
          {ADMIN_CLASSES.map((cls) => (
            <option key={cls} value={cls}>
              {cls}
            </option>
          ))}
        </SelectField>

        <SelectField
          label="Khóa học"
          value={filters.cohort}
          onChange={(e) =>
            setFilters((prev) => ({ ...prev, cohort: e.target.value }))
          }
        >
          {ADMIN_COHORTS.map((coh) => (
            <option key={coh} value={coh}>
              {coh}
            </option>
          ))}
        </SelectField>

        <SelectField
          label="Trạng thái tài khoản"
          value={filters.accountStatus}
          onChange={(e) =>
            setFilters((prev) => ({ ...prev, accountStatus: e.target.value }))
          }
        >
          {ADMIN_ACCOUNT_STATUS_FILTERS.map((st) => (
            <option key={st} value={st}>
              {st}
            </option>
          ))}
        </SelectField>
      </section>

      {/* 4 KPI Cards */}
      <section className="admin-kpi-grid" aria-label="Chỉ số tổng quan">
        <KPICard
          label="Tổng sinh viên xác thực"
          value={snapshot.kpis.verifiedStudents.toLocaleString("vi-VN")}
          icon={<Users size={20} />}
          trendDirection="up"
          trendTone="positive"
          trendText={snapshot.kpis.verifiedTrend}
        />
        <KPICard
          label="Tỷ lệ ghép đôi thành công"
          value={`${snapshot.kpis.matchRate}%`}
          icon={<Heart size={20} />}
          trendDirection="up"
          trendTone="positive"
          trendText={snapshot.kpis.matchTrend}
        />
        <KPICard
          label="Phòng chat đang hoạt động"
          value={snapshot.kpis.activeChats.toLocaleString("vi-VN")}
          icon={<MessageSquare size={20} />}
          trendDirection="up"
          trendTone="positive"
          trendText={snapshot.kpis.chatsTrend}
        />
        <KPICard
          label="Báo cáo vi phạm mới"
          value={snapshot.kpis.newReports}
          icon={<ShieldAlert size={20} />}
          trendDirection="down"
          trendTone="positive"
          trendText={snapshot.kpis.reportsTrend}
        />
      </section>

      {/* Widget 1 & Widget 4 Row */}
      <div className="admin-dashboard-row admin-row-wide-left">
        {/* Widget 1: Đăng ký & Xác thực sinh viên theo thời gian */}
        <article className="admin-card admin-widget">
          <div className="admin-widget-head">
            <div>
              <h2>Đăng ký &amp; Xác thực sinh viên theo thời gian</h2>
              <p className="admin-widget-sub">
                {snapshot.rangeLabel} ({snapshot.rangeSpan}) · Tỷ lệ xác thực:{" "}
                <strong>{snapshot.verificationRatePercent}%</strong>
              </p>
            </div>
            <div className="admin-legend" aria-hidden="true">
              <span className="admin-legend-item">
                <span className="legend-dot legend-violet" /> Lượt đăng ký (
                {snapshot.totalRegistrations.toLocaleString("vi-VN")})
              </span>
              <span className="admin-legend-item">
                <span className="legend-dot legend-emerald" /> Đã xác thực SV (
                {snapshot.totalVerified.toLocaleString("vi-VN")})
              </span>
            </div>
          </div>

          <div className="admin-chart-wrap">
            <svg
              viewBox={`0 0 ${chartW} ${chartH}`}
              className="admin-svg-chart"
              role="img"
              aria-label={`Biểu đồ lượt đăng ký (${snapshot.totalRegistrations}) và xác thực sinh viên (${snapshot.totalVerified}) trong ${snapshot.rangeLabel}`}
            >
              {[0, 0.33, 0.66, 1].map((ratio, idx) => {
                const y = 14 + (chartH - 42) * (1 - ratio);
                const tickVal = Math.round(regMax * ratio);
                return (
                  <g key={idx}>
                    <line
                      x1={40}
                      y1={y}
                      x2={chartW - 16}
                      y2={y}
                      className="chart-grid-line"
                    />
                    <text x={32} y={y + 4} textAnchor="end" className="chart-axis-text">
                      {tickVal}
                    </text>
                  </g>
                );
              })}

              <polyline
                fill="none"
                stroke="#7c3aed"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
                points={regLine.points}
              />
              <polyline
                fill="none"
                stroke="#10b981"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
                points={verifyLine.points}
              />

              {regLine.coords.map((pt, idx) => (
                <g key={snapshot.series[idx].dateLabel}>
                  <circle cx={pt.x} cy={pt.y} r="3.5" fill="#7c3aed" />
                  <circle
                    cx={verifyLine.coords[idx].x}
                    cy={verifyLine.coords[idx].y}
                    r="3.5"
                    fill="#10b981"
                  />
                  <text
                    x={pt.x}
                    y={chartH - 6}
                    textAnchor="middle"
                    className="chart-axis-text"
                  >
                    {snapshot.series[idx].dateLabel}
                  </text>
                </g>
              ))}
            </svg>
          </div>
        </article>

        {/* Widget 4: Phân loại vi phạm & Số đã xử lý (đúng 5 lý do cố định) */}
        <article className="admin-card admin-widget">
          <div className="admin-widget-head">
            <div>
              <h2>Phân loại vi phạm &amp; Số đã xử lý</h2>
              <p className="admin-widget-sub">
                {snapshot.resolvedViolations}/{snapshot.totalViolations} báo cáo
                đã xử lý theo 5 lý do chuẩn
              </p>
            </div>
          </div>

          <div className="admin-donut-layout">
            <div className="admin-donut-wrap">
              <svg
                viewBox="0 0 140 140"
                className="admin-donut-svg"
                role="img"
                aria-label={`Tổng ${snapshot.totalViolations} báo cáo vi phạm thuộc 5 nhóm`}
              >
                <circle
                  cx="70"
                  cy="70"
                  r={donutRadius}
                  fill="none"
                  stroke="var(--bg-subtle)"
                  strokeWidth="16"
                />
                {donutSegments.map((seg) => (
                  <circle
                    key={seg.reason}
                    cx="70"
                    cy="70"
                    r={donutRadius}
                    fill="none"
                    stroke={seg.color}
                    strokeWidth="16"
                    strokeDasharray={seg.dasharray}
                    strokeDashoffset={seg.dashoffset}
                    transform="rotate(-90 70 70)"
                  />
                ))}
              </svg>
              <div className="admin-donut-center">
                <strong>{snapshot.totalViolations}</strong>
                <span>báo cáo</span>
              </div>
            </div>

            <ul className="admin-violation-list">
              {snapshot.violations.map((item) => {
                const resolvedRatio =
                  item.total > 0
                    ? Math.round((item.resolved / item.total) * 100)
                    : 0;
                return (
                  <li key={item.reason} className="admin-violation-item">
                    <div className="admin-violation-row">
                      <span className="admin-violation-name">
                        <span
                          className="legend-dot"
                          style={{ background: item.color }}
                          aria-hidden="true"
                        />
                        {item.reason}
                      </span>
                      <span className="admin-violation-counts">
                        <strong>
                          {item.resolved}/{item.total}
                        </strong>{" "}
                        đã xử lý
                      </span>
                    </div>
                    <div className="admin-mini-bar" aria-hidden="true">
                      <div
                        className="admin-mini-bar-fill"
                        style={{
                          width: `${resolvedRatio}%`,
                          background: item.color,
                        }}
                      />
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        </article>
      </div>

      {/* Widget 2: Trạng thái hồ sơ & Trạng thái xử lý tài khoản */}
      <section
        className="admin-dashboard-row admin-row-equal"
        aria-label="Thống kê trạng thái hồ sơ và xử lý tài khoản"
      >
        <article className="admin-card admin-widget">
          <div className="admin-widget-head">
            <div>
              <h2>Thống kê Trạng thái hồ sơ</h2>
              <p className="admin-widget-sub">
                Phân bố trạng thái hiển thị của tài khoản sinh viên
              </p>
            </div>
          </div>
          <ul className="admin-status-bars">
            {snapshot.profileStatuses.map((item) => (
              <li key={item.label} className="admin-status-bar-item">
                <div className="admin-status-bar-top">
                  <StatusBadge status={item.tone} label={item.label} />
                  <span className="admin-status-metric">
                    <strong>{item.count.toLocaleString("vi-VN")}</strong> (
                    {item.percent}%)
                  </span>
                </div>
                <div className="admin-progress-track" aria-hidden="true">
                  <div
                    className={`admin-progress-fill tone-${item.tone}`}
                    style={{ width: `${Math.max(item.percent, item.count > 0 ? 4 : 0)}%` }}
                  />
                </div>
              </li>
            ))}
          </ul>
        </article>

        <article className="admin-card admin-widget">
          <div className="admin-widget-head">
            <div>
              <h2>Trạng thái xử lý tài khoản</h2>
              <p className="admin-widget-sub">
                Các biện pháp kỷ luật đã áp dụng trong hệ thống
              </p>
            </div>
          </div>
          <ul className="admin-status-bars">
            {snapshot.enforcementStatuses.map((item) => (
              <li key={item.label} className="admin-status-bar-item">
                <div className="admin-status-bar-top">
                  <StatusBadge status={item.tone} label={item.label} />
                  <span className="admin-status-metric">
                    <strong>{item.count.toLocaleString("vi-VN")}</strong> (
                    {item.percent}%)
                  </span>
                </div>
                <div className="admin-progress-track" aria-hidden="true">
                  <div
                    className={`admin-progress-fill tone-${item.tone}`}
                    style={{ width: `${Math.max(item.percent, item.count > 0 ? 6 : 0)}%` }}
                  />
                </div>
              </li>
            ))}
          </ul>
        </article>
      </section>

      {/* Widget 3: Lượt thích & Kết nối theo thời gian + Bảng Tỷ lệ ghép đôi */}
      <div className="admin-dashboard-row admin-row-equal">
        <article className="admin-card admin-widget">
          <div className="admin-widget-head">
            <div>
              <h2>Lượt thích &amp; Kết nối theo thời gian</h2>
              <p className="admin-widget-sub">
                Tổng {snapshot.totalLikes.toLocaleString("vi-VN")} lượt thích ·{" "}
                {snapshot.totalMatches.toLocaleString("vi-VN")} kết nối
              </p>
            </div>
            <div className="admin-legend" aria-hidden="true">
              <span className="admin-legend-item">
                <span className="legend-dot legend-rose" /> Lượt thích
              </span>
              <span className="admin-legend-item">
                <span className="legend-dot legend-violet" /> Kết nối
              </span>
            </div>
          </div>

          <div className="admin-chart-wrap">
            <svg
              viewBox={`0 0 ${chartW} ${chartH}`}
              className="admin-svg-chart"
              role="img"
              aria-label={`Biểu đồ lượt thích (${snapshot.totalLikes}) và kết nối (${snapshot.totalMatches})`}
            >
              {[0, 0.33, 0.66, 1].map((ratio, idx) => {
                const y = 14 + (chartH - 42) * (1 - ratio);
                const tickVal = Math.round(likesMax * ratio);
                return (
                  <g key={idx}>
                    <line
                      x1={40}
                      y1={y}
                      x2={chartW - 16}
                      y2={y}
                      className="chart-grid-line"
                    />
                    <text x={32} y={y + 4} textAnchor="end" className="chart-axis-text">
                      {tickVal}
                    </text>
                  </g>
                );
              })}
              <polyline
                fill="none"
                stroke="#e11d48"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
                points={likesLine.points}
              />
              <polyline
                fill="none"
                stroke="#7c3aed"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
                points={matchesLine.points}
              />
              {likesLine.coords.map((pt, idx) => (
                <g key={snapshot.series[idx].dateLabel}>
                  <circle cx={pt.x} cy={pt.y} r="3.5" fill="#e11d48" />
                  <circle
                    cx={matchesLine.coords[idx].x}
                    cy={matchesLine.coords[idx].y}
                    r="3.5"
                    fill="#7c3aed"
                  />
                  <text
                    x={pt.x}
                    y={chartH - 6}
                    textAnchor="middle"
                    className="chart-axis-text"
                  >
                    {snapshot.series[idx].dateLabel}
                  </text>
                </g>
              ))}
            </svg>
          </div>
        </article>

        <article className="admin-card admin-widget">
          <div className="admin-widget-head">
            <div>
              <h2>Tỷ lệ ghép đôi theo phân khúc</h2>
              <p className="admin-widget-sub">
                So sánh hiệu quả kết nối theo Khoa, Khóa học và Nhóm sở thích
              </p>
            </div>
            <div
              className="admin-segment-pills"
              role="tablist"
              aria-label="Phân khúc tỷ lệ ghép đôi"
            >
              {[
                { id: "faculty", label: "Theo Khoa" },
                { id: "cohort", label: "Theo Khóa" },
                { id: "interest", label: "Nhóm sở thích" },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={matchTab === tab.id}
                  className={`admin-pill-btn ${matchTab === tab.id ? "active" : ""}`.trim()}
                  onClick={() => setMatchTab(tab.id as MatchTab)}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="admin-table-wrap">
            <table className="admin-table admin-compact-table">
              <thead>
                <tr>
                  <th>Phân khúc</th>
                  <th>Lượt thích</th>
                  <th>Kết nối</th>
                  <th>Tỷ lệ ghép đôi</th>
                </tr>
              </thead>
              <tbody>
                {matchRows.map((row) => (
                  <tr key={row.name}>
                    <td>
                      <strong>{row.name}</strong>
                    </td>
                    <td>{row.likes.toLocaleString("vi-VN")}</td>
                    <td>{row.matches.toLocaleString("vi-VN")}</td>
                    <td>
                      <div className="admin-rate-cell">
                        <span className="admin-rate-value">
                          {row.ratePercent}%
                        </span>
                        <div className="admin-rate-bar" aria-hidden="true">
                          <div
                            className="admin-rate-bar-fill"
                            style={{
                              width: `${Math.min(100, row.ratePercent * 2)}%`,
                            }}
                          />
                        </div>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </article>
      </div>

      {/* Widget 5: Tài khoản bị báo cáo nhiều / Đang xử lý (che email) & Top sở thích */}
      <div className="admin-dashboard-row admin-row-wide-left">
        <article className="admin-table-card">
          <div className="admin-card-header-row">
            <div>
              <h2>Tài khoản bị báo cáo nhiều / Đang xử lý</h2>
              <p className="admin-widget-sub">
                Email sinh viên được che bảo mật theo quy trình nội bộ
              </p>
            </div>
            <Link to="/admin/users" className="admin-inline-link">
              Quản lý tài khoản →
            </Link>
          </div>

          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Tài khoản (đã che email)</th>
                  <th>Khoa / Khóa</th>
                  <th>Số báo cáo</th>
                  <th>Lý do chính</th>
                  <th>Trạng thái xử lý</th>
                </tr>
              </thead>
              <tbody>
                {snapshot.reportedAccounts.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="admin-empty-cell">
                      Không có tài khoản bị báo cáo phù hợp với bộ lọc hiện tại.
                    </td>
                  </tr>
                ) : (
                  snapshot.reportedAccounts.map((acc) => {
                    const badgeTone =
                      acc.enforcementStatus === "Khóa vĩnh viễn" ||
                      acc.enforcementStatus === "Tạm khóa"
                        ? "danger"
                        : acc.enforcementStatus === "Cảnh cáo"
                          ? "pending"
                          : "muted";
                    return (
                      <tr key={acc.id}>
                        <td>
                          <div className="admin-user-cell">
                            <strong>{acc.fullName}</strong>
                            <span>{maskEmail(acc.email)}</span>
                          </div>
                        </td>
                        <td>
                          {acc.faculty} · {acc.cohort}
                        </td>
                        <td>
                          <strong>{acc.reportCount}</strong>
                        </td>
                        <td>{acc.mainReason}</td>
                        <td>
                          <StatusBadge
                            status={badgeTone}
                            label={acc.enforcementStatus}
                          />
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </article>

        <article className="admin-card admin-widget">
          <div className="admin-widget-head">
            <div>
              <h2>Top sở thích được sinh viên chọn nhiều nhất</h2>
              <p className="admin-widget-sub">Số sinh viên đang gắn thẻ trên hồ sơ</p>
            </div>
          </div>

          <ol className="admin-top-interests">
            {snapshot.topInterests.map((item) => {
              const widthPct = Math.round((item.count / topInterestMax) * 100);
              return (
                <li key={item.name} className="admin-interest-rank-row">
                  <span className="admin-rank-num">{item.rank}</span>
                  <div className="admin-rank-label">
                    <strong>{item.name}</strong>
                    <span>{item.group}</span>
                  </div>
                  <div className="admin-rank-bar-track" aria-hidden="true">
                    <div
                      className="admin-rank-bar-fill"
                      style={{ width: `${widthPct}%` }}
                    />
                  </div>
                  <strong className="admin-rank-count">
                    {item.count.toLocaleString("vi-VN")}
                  </strong>
                </li>
              );
            })}
          </ol>
        </article>
      </div>

      {/* Export Modal */}
      {exportOpen && (
        <Modal
          title="Xuất báo cáo thống kê"
          description="Chọn định dạng tệp báo cáo theo bộ lọc hiện tại."
          icon={<Download size={20} />}
          onClose={() => setExportOpen(false)}
          size="sm"
        >
          <div className="admin-export-summary">
            <p>
              <strong>Phạm vi:</strong> {snapshot.rangeLabel} · {filters.faculty} ·{" "}
              {filters.cohort}
            </p>
          </div>

          <div
            className="admin-export-formats"
            role="radiogroup"
            aria-label="Định dạng xuất báo cáo"
          >
            <button
              type="button"
              role="radio"
              aria-checked={exportFormat === "CSV"}
              className={`admin-format-option ${exportFormat === "CSV" ? "selected" : ""}`.trim()}
              onClick={() => setExportFormat("CSV")}
            >
              <FileSpreadsheet size={20} aria-hidden="true" />
              <div>
                <strong>Bảng tính CSV (.csv)</strong>
                <span>Dữ liệu thô UTF-8 mở bằng Excel / Google Sheets</span>
              </div>
            </button>

            <button
              type="button"
              role="radio"
              aria-checked={exportFormat === "PDF"}
              className={`admin-format-option ${exportFormat === "PDF" ? "selected" : ""}`.trim()}
              onClick={() => setExportFormat("PDF")}
            >
              <FileText size={20} aria-hidden="true" />
              <div>
                <strong>Tài liệu PDF (.pdf)</strong>
                <span>Bản tóm tắt chỉ số và biểu đồ (demo)</span>
              </div>
            </button>
          </div>

          <div className="modal-actions">
            <Button variant="secondary" onClick={() => setExportOpen(false)}>
              Hủy
            </Button>
            <Button
              variant="adminPrimary"
              leftIcon={<Download size={16} />}
              onClick={handleExportConfirm}
            >
              Tải xuống {exportFormat}
            </Button>
          </div>
        </Modal>
      )}
    </div>
  );
}
