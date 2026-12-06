import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, Outlet, useLocation } from "react-router-dom";
import {
  ArrowDownLeft,
  ArrowUpRight,
  Heart,
  MessageCircle,
} from "lucide-react";
import { Brand } from "../ui";
import "./coastal-auth.css";

function CoastalScene() {
  const [motion, setMotion] = useState(false);
  const [playing, setPlaying] = useState(false);
  useEffect(() => {
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    function update() {
      setMotion(!preference.matches);
      if (preference.matches) setPlaying(false);
    }
    update();
    preference.addEventListener("change", update);
    return () => preference.removeEventListener("change", update);
  }, []);
  return (
    <aside
      className="coastal-scene"
      aria-label="Minh họa kết nối sinh viên bên bờ biển"
    >
      <img
        className="coastal-poster"
        src="/media/coastal-poster.jpg"
        alt="Đồng cỏ và hải đăng trên vách đá bên bờ biển lúc hoàng hôn"
      />
      {motion && (
        <video
          className={`coastal-video${playing ? " is-ready" : ""}`}
          autoPlay
          muted
          loop
          playsInline
          preload="metadata"
          poster="/media/coastal-poster.jpg"
          aria-hidden="true"
          onPlaying={() => setPlaying(true)}
          onError={() => setPlaying(false)}
        >
          <source
            src="/media/coastal-loop.mp4"
            type="video/mp4"
            onError={() => setPlaying(false)}
          />
        </video>
      )}
      <span className="coastal-scene-label">MỘT CHÚT TÌNH CỜ</span>
      <div className="coastal-cards" aria-hidden="true">
        <div className="coastal-card coastal-profile-card" data-enter="card">
          <div className="coastal-card-top">
            <span>HỒ SƠ SINH VIÊN</span>
            <Heart size={15} />
          </div>
          <div className="coastal-profile-line">
            <img src="/images/linh.jpg" alt="" />
            <div>
              <strong>Khánh Linh, 21</strong>
              <span>Truyền thông · Khóa 2024</span>
            </div>
          </div>
          <div className="coastal-profile-footer">
            <span>Thích cà phê & những chuyến đi</span>
            <ArrowUpRight size={16} />
          </div>
        </div>
        <div className="coastal-card coastal-chat-card" data-enter="card">
          <div className="coastal-chat-top">
            <MessageCircle size={17} />
            <strong>Bắt đầu trò chuyện</strong>
          </div>
          <p>Cuối tuần này, cà phê nhé?</p>
          <span className="coastal-chat-reply">
            Có một quán mình muốn thử ☕
          </span>
          <div className="coastal-chat-footer">
            <span>MỘT LỜI CHÀO LÀ ĐỦ</span>
            <ArrowUpRight size={14} />
          </div>
        </div>
        <div className="coastal-card coastal-interest-card" data-enter="card">
          <div className="coastal-interest-top">
            <span>ĐIỀU MÌNH THÍCH</span>
            <ArrowDownLeft size={16} />
          </div>
          <p>
            Cùng một
            <br />
            <em>nhịp.</em>
          </p>
          <div className="coastal-interest-tags">
            <span>Cà phê</span>
            <span>Âm nhạc</span>
            <span>Du lịch</span>
          </div>
        </div>
      </div>
      <div className="coastal-corner">
        Chào bạn,
        <br />
        <em>một người mới.</em>
      </div>
      <span className="coastal-illustration-label">
        Hồ sơ và hội thoại minh họa
      </span>
    </aside>
  );
}

export function CoastalAuthLayout({ children }: { children?: ReactNode }) {
  const { pathname } = useLocation();
  const welcome = pathname === "/" && !children;
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (preference.matches) return;
    const root = ref.current;
    if (!root) return;
    const cards = [
      ...root.querySelectorAll<HTMLElement>('[data-enter="card"]'),
    ];
    const animations = cards.map((node, cardIndex) => {
      const restingTransform = getComputedStyle(node).transform;
      const baseTransform = restingTransform === "none" ? "" : restingTransform;
      const delay = [0, 90, 180][cardIndex] ?? 0;
      const animation = node.animate(
        [
          {
            opacity: 0,
            transform:
              `${baseTransform} translate3d(0, 14px, 0) scale(0.98)`.trim(),
          },
          { opacity: 1, transform: restingTransform },
        ],
        {
          duration: 560,
          delay,
          easing: "cubic-bezier(0.16, 1, 0.3, 1)",
          fill: "backwards",
        },
      );
      void animation.finished.then(() => animation.cancel()).catch(() => {});
      return animation;
    });
    function reduceMotion() {
      if (preference.matches)
        animations.forEach((animation) => animation.cancel());
    }
    preference.addEventListener("change", reduceMotion);
    return () => {
      preference.removeEventListener("change", reduceMotion);
      animations.forEach((animation) => animation.cancel());
    };
  }, []);
  return (
    <div
      className={`coastal-auth ${welcome ? "coastal-welcome" : "coastal-form-page"}`}
      ref={ref}
    >
      <a className="skip-link" href="#auth-content">
        Đến nội dung chính
      </a>
      <CoastalScene />
      <div className="coastal-column">
        <header className="coastal-header" data-enter="header">
          <Link
            to="/"
            className="brand-link"
            aria-label="studentdating, về trang đầu"
          >
            <Brand />
          </Link>
        </header>
        <main id="auth-content" className="coastal-content">
          <div key={pathname} className="coastal-route-stage">
            {children ?? <Outlet />}
          </div>
        </main>
        <footer className="coastal-footer">
          Dành cho sinh viên từ 18 tuổi
        </footer>
      </div>
    </div>
  );
}

export function WelcomePage({ onDemo }: { onDemo?: () => void }) {
  return (
    <section
      className="coastal-welcome-content"
      aria-labelledby="welcome-title"
    >
      <h1 id="welcome-title">
        <span data-enter="line">Gặp người mới.</span>
        <span data-enter="line">Bắt đầu từ</span>
        <em data-enter="line">một lời chào.</em>
      </h1>
      <p className="coastal-lede" data-enter="lede">
        Kết nối với sinh viên cùng trường qua hồ sơ rõ ràng và những điểm chung
        gần gũi. Chỉ mở trò chuyện khi cả hai cùng đồng ý.
      </p>
      <div className="coastal-welcome-actions" data-enter="actions">
        <div className="coastal-welcome-primary">
          <Link className="coastal-cta" to="/register">
            Tạo tài khoản{" "}
            <span className="coastal-cta-badge" aria-hidden="true">
              <ArrowUpRight size={17} />
            </span>
          </Link>
          <Link className="coastal-signin" to="/login">
            Đăng nhập
          </Link>
        </div>
        {onDemo && (
          <button type="button" className="coastal-demo-link" onClick={onDemo}>
            Trải nghiệm demo
          </button>
        )}
      </div>
    </section>
  );
}
