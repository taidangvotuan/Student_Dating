import { Flag, History, IdCard, ShieldAlert } from "lucide-react";
import { EmptyState, KPICard, StatusBadge } from "../../components/ui";
import { useModerator } from "./ModeratorContext";
import "./ModeratorHistoryPage.css";

function getActionBadgeStatus(action: string) {
  if (
    action.includes("Phê duyệt") ||
    action.includes("Gỡ cờ") ||
    action.includes("Bác bỏ")
  ) {
    return "active" as const;
  }
  if (
    action.includes("Từ chối") ||
    action.includes("Khóa") ||
    action.includes("Ẩn")
  ) {
    return "danger" as const;
  }
  if (action.includes("Cảnh cáo") || action.includes("Tạm khóa")) {
    return "pending" as const;
  }
  return "muted" as const;
}

export default function ModeratorHistoryPage() {
  const {
    history,
    pendingVerificationsCount,
    openReportsCount,
    flaggedContentCount,
  } = useModerator();

  return (
    <section className="mod-history-page" aria-label="Lịch sử xử lý của tôi">
      <header className="mod-history-header">
        <div>
          <h1>Lịch sử xử lý của tôi</h1>
          <p>
            Bảng ghi nhận toàn bộ thao tác duyệt thẻ, xử lý báo cáo và kiểm
            duyệt nội dung trong phiên làm việc demo.
          </p>
        </div>
      </header>

      <div className="mod-history-kpis">
        <KPICard
          label="Thao tác đã ghi nhận"
          value={history.length}
          icon={<History size={20} />}
          trendText="Cập nhật tức thì"
          trendDirection="up"
        />
        <KPICard
          label="Thẻ SV đang chờ"
          value={pendingVerificationsCount}
          icon={<IdCard size={20} />}
          trendText="Hàng đợi xác thực"
          trendDirection="neutral"
        />
        <KPICard
          label="Báo cáo đang mở"
          value={openReportsCount}
          icon={<Flag size={20} />}
          trendText="Theo SLA ưu tiên"
          trendDirection="neutral"
        />
        <KPICard
          label="Nội dung AI gắn cờ"
          value={flaggedContentCount}
          icon={<ShieldAlert size={20} />}
          trendText="Chờ kiểm tra thủ công"
          trendDirection="neutral"
        />
      </div>

      <div className="mod-history-table-card">
        {history.length === 0 ? (
          <EmptyState
            title="Chưa có lịch sử xử lý"
            description="Thực hiện phê duyệt, từ chối hoặc xử lý báo cáo để xem nhật ký tại đây."
          />
        ) : (
          <div className="mod-history-table-wrap">
            <table className="mod-history-table">
              <caption>
                Nhật ký thao tác kiểm duyệt trong ca làm việc hiện tại
              </caption>
              <thead>
                <tr>
                  <th scope="col">Thời gian</th>
                  <th scope="col">Mã ticket</th>
                  <th scope="col">Đối tượng</th>
                  <th scope="col">Hành động</th>
                  <th scope="col">Lý do giải trình</th>
                </tr>
              </thead>
              <tbody>
                {history.map((row) => (
                  <tr key={row.id}>
                    <td>{row.time}</td>
                    <td className="mod-history-ticket">{row.ticketId}</td>
                    <td>{row.target}</td>
                    <td>
                      <StatusBadge
                        status={getActionBadgeStatus(row.action)}
                        label={row.action}
                      />
                    </td>
                    <td>{row.reason}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}
