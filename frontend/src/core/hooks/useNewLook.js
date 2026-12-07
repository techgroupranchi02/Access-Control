import { useContext } from 'react';
import { FestivalContext } from '../context/FestivalContext';

/**
 * True when the open festival is trying the new page look on the real-data pages (Voting, Attendance,
 * Registration, Payouts, Team): the festival config's demo.newLook, set by NEW_LOOK_EVENT_IDS on the backend.
 * Layout adds .fc-look-v2 to the main area; pages swap in the shared page pieces (PageParts) when it is on.
 */
export function useNewLook() {
  const festival = useContext(FestivalContext); // null-safe outside the provider
  return Boolean(festival?.demo?.newLook);
}
