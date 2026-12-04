/**
 * ModuleGate Component
 * Renders children ONLY if the specified module is enabled for the active edition.
 * 
 * Usage:
 *   <ModuleGate module="jury">
 *     <JuryPage />
 *   </ModuleGate>
 */

import { useFestivalConfig } from '../hooks/useFestivalConfig';

/** `anyOf`: open when any of these modules is on (e.g. Communications = chat or comms). */
export default function ModuleGate({ module, feature, anyOf, fallback = null, children }) {
  const { isModuleEnabled, isFeatureEnabled } = useFestivalConfig();
  const check = (key) => (isModuleEnabled ? isModuleEnabled(key) : isFeatureEnabled(key));
  const enabled = Array.isArray(anyOf) && anyOf.length ? anyOf.some(check) : check(module || feature);

  return enabled ? children : fallback;
}
