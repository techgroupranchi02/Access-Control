/**
 * DemoPagesGate: shows a demo-data page only for demo festivals.
 *
 * Schedule, Tasks Board, Sponsors, Guests & Hospitality, Communications, Discovery and Analytics run on demo data
 * for presentations (core/data/demo*.js), not on the festival's records. They show only for festivals whose config
 * has demo.pages (DEMO_PAGES_EVENT_IDS on the backend; ADR 0011 Amendment 2). Every other festival sees
 * "Coming soon", like the Dashboard.
 */

import React from 'react';
import { useFestivalConfig } from '../../hooks/useFestivalConfig';

export default function DemoPagesGate({ title, icon, children }) {
  const { currentFestival, demo, loading } = useFestivalConfig() || {};

  if (demo?.pages) return children;
  // While the festival's config loads, show nothing rather than flashing "Coming soon" on a demo festival
  if (loading) return null;

  return (
    <div className="fc-coming-soon-page">
      <div className="fc-page-header">
        <div>
          <h1 className="fc-page-title">{title}</h1>
          {currentFestival?.name && <p className="fc-page-subtitle">{currentFestival.name}</p>}
        </div>
      </div>
      <div className="fc-coming-soon">
        {icon && <span className="fc-coming-soon-icon">{icon}</span>}
        <h2>Coming soon</h2>
        <p>{title} is on its way. Until then, use the sidebar to go to Submissions, Audience, Payouts and Team.</p>
      </div>
    </div>
  );
}
