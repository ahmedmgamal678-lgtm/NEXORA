"use client";

import { ReactNode, useState } from "react";

type PortalTab = { id: string; label: string; content: ReactNode };

export default function PortalTabs({ tabs }: { tabs: PortalTab[] }) {
  const [active, setActive] = useState(tabs[0]?.id ?? "");
  const selected = tabs.find((tab) => tab.id === active) ?? tabs[0];

  return (
    <div style={{ width: "100%", minWidth: 0 }}>
      <div role="tablist" aria-label="Client portal sections" style={{
        display: "flex", flexWrap: "nowrap", gap: 8, width: "100%",
        overflowX: "auto", padding: "8px 4px 14px", margin: "4px 0 22px",
        borderBottom: "1px solid #393451", scrollbarWidth: "thin"
      }}>
        {tabs.map((tab) => {
          const isActive = tab.id === active;
          return (
            <button key={tab.id} type="button" role="tab"
              aria-selected={isActive} aria-controls={`portal-panel-${tab.id}`}
              onClick={() => setActive(tab.id)}
              style={{
                flex: "1 0 auto", minWidth: 112, minHeight: 46, padding: "10px 16px",
                borderRadius: 12, border: isActive ? "1px solid #8b5cf6" : "1px solid #393451",
                color: isActive ? "#fff" : "#c8c4d8",
                background: isActive ? "linear-gradient(135deg,#7045c5,#4d328f)" : "#171525",
                fontWeight: 650, cursor: "pointer", whiteSpace: "nowrap",
                boxShadow: isActive ? "0 5px 18px #7045c544" : "none"
              }}>
              {tab.label}
            </button>
          );
        })}
      </div>
      {selected && <div id={`portal-panel-${selected.id}`} role="tabpanel" style={{ width: "100%" }}>
        {selected.content}
      </div>}
    </div>
  );
}
