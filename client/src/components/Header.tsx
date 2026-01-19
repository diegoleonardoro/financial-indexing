import { FileText } from "lucide-react";
import "./Header.css";

export function Header() {
  return (
    <header className="header">
      <div className="header-content">
        <div className="logo">
          <div className="logo-icon">
            <FileText size={20} strokeWidth={2} />
          </div>
          <span className="logo-text">Financials Indexing</span>
        </div>
        <div className="header-status">
          <span className="status-dot"></span>
          <span className="status-text">Connected</span>
        </div>
      </div>
    </header>
  );
}

