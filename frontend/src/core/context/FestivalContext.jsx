/**
 * Festival Context
 * Manages current festival selection, feature config, and user permissions.
 */

import { createContext, useState, useEffect, useCallback } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import api from '../services/api';
import { setDemoSubmissions } from '../demo/submissions';
import { useAuth } from '../hooks/useAuth';
import FestivalSelectionModal from '../components/common/FestivalSelectionModal';
import { checkRouteAccess, getPrimaryAccessibleRoute } from '../utils/routePermissions';

export const FestivalContext = createContext(null);

export function FestivalProvider({ children }) {
  const { user, refreshProfile } = useAuth() || {};
  const navigate = useNavigate();
  const location = useLocation();
  const [festivals, setFestivals] = useState([]);
  const [currentFestival, setCurrentFestival] = useState(null);
  const [features, setFeatures] = useState([]);
  const [demo, setDemo] = useState({}); // demo flags from the festival config (ADR 0011)
  const [userPermissions, setUserPermissions] = useState({});
  const [permissionDetails, setPermissionDetails] = useState([]);
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);
  const [currentUserGroup, setCurrentUserGroup] = useState(null);
  const [loading, setLoading] = useState(false);
  const [isFestivalModalOpen, setIsFestivalModalOpen] = useState(false);

  const openFestivalModal = useCallback(() => setIsFestivalModalOpen(true), []);
  const closeFestivalModal = useCallback(() => setIsFestivalModalOpen(false), []);

  // Load editions/festivals on mount
  useEffect(() => {
    loadFestivals();
  }, []);

  const loadFestivals = async () => {
    try {
      const res = await api.get('/events');
      setFestivals(res.data);

      // 1. Check URL query parameters (?festival=... or ?edition=...)
      try {
        const urlParams = new URLSearchParams(window.location.search);
        const queryId = urlParams.get('festival') || urlParams.get('edition');
        if (queryId) {
          const match = res.data.find(f => f.id === parseInt(queryId, 10) || String(f.id) === String(queryId) || f.slug === queryId);
          if (match) {
            selectFestival(match, true);
            return;
          }
        }
      } catch (e) {
        console.warn('Failed to parse URL query params', e);
      }

      const hasMultipleFestivals = res.data && res.data.length > 1;
      const alreadyChosenInSession = sessionStorage.getItem('fc_festival_selected') === '1';

      // 2. Saved edition/festival IF it is active (saas_enabled)
      const savedId = localStorage.getItem('currentEditionId') || localStorage.getItem('currentFestivalId');
      let targetFest = null;
      if (savedId) {
        targetFest = res.data.find(f => f.id === parseInt(savedId, 10));
      }
      if (!targetFest) {
        // Prioritize first SaaS-active festival (e.g. Delhi Shorts, NEZ)
        targetFest = res.data.find(f => f.saas_enabled === 1 || f.saas_enabled === true) || res.data[0];
      }

      // 3. Multi-festival prompt on login:
      // If the user administers multiple festivals and hasn't explicitly chosen one this session, open modal!
      if (hasMultipleFestivals && !alreadyChosenInSession) {
        if (targetFest) {
          // Pre-select targetFest in background so background layout doesn't crash, but do not mark chosen
          selectFestival(targetFest, false);
        }
        setIsFestivalModalOpen(true);
        return;
      }

      // 4. Single festival or already chosen this session:
      if (targetFest) {
        selectFestival(targetFest, true);
      }
    } catch {
      console.error('Failed to load editions/festivals');
    }
  };

  const selectFestival = useCallback(async (festival, markChosen = true) => {
    if (!festival) return;
    setLoading(true);
    setDemo({});
    setCurrentFestival(festival);
    localStorage.setItem('currentFestivalId', festival.id);
    localStorage.setItem('currentEditionId', festival.id);

    try {
      // Parallel fetch: edition modules and scoped user profile
      const [configRes, meData] = await Promise.all([
        api.get(`/events/${festival.id}/config`, {
          headers: { 'X-Event-Id': festival.id },
        }),
        refreshProfile ? refreshProfile(festival.id) : api.get('/auth/me', {
          headers: { 'X-Event-Id': festival.id },
        }).then(r => r.data),
      ]);

      if (configRes.data.event) {
        setCurrentFestival(configRes.data.event);
      }
      const mods = configRes.data.modules || configRes.data.features || [];
      // Before features load, so the gated Submissions page's first request already knows (ADR 0011)
      setDemoSubmissions(festival.id, Boolean(configRes.data.demo?.submissions), { actorName: meData?.name || meData?.user?.name });
      setDemo(configRes.data.demo || {});
      setFeatures(mods);

      const perms = meData?.permissions || {};
      const newGroup = meData?.current_group || null;
      const newIsSuperAdmin = Boolean(
        (perms && perms['*']) ||
        (Array.isArray(perms) && perms.includes('*')) ||
        meData?.isSuperAdmin
      );

      setUserPermissions(perms);
      setIsSuperAdmin(newIsSuperAdmin);
      setCurrentUserGroup(newGroup);

      if (markChosen) {
        sessionStorage.setItem('fc_festival_selected', '1');
        setIsFestivalModalOpen(false);

        // Helper check functions using newly fetched state
        // exact: only this module, without its aliases (Communications needs comms itself, not chat)
        const isModEnabled = (key, exact = false) => {
          if (!key) return true;
          const aliases = {
            'review_dashboard': ['submissions', 'review_dashboard'],
            'team_management': ['team', 'team_management'],
            'edition_settings': ['settings', 'edition_settings'],
            'calendar': ['tasks', 'schedule', 'calendar'],
            'payments': ['payouts', 'payments'],
            'team': ['team', 'team_management'],
            'settings': ['settings', 'edition_settings'],
            'schedule': ['tasks', 'schedule', 'calendar'],
            'payouts': ['payouts', 'payments'],
            'chat': ['chat', 'comms'],
            'comms': ['comms', 'chat']
          };
          const targetKeys = exact ? [key] : (aliases[key] || [key]);
          return mods.some(f => 
            (targetKeys.includes(f.module_key) || targetKeys.includes(f.feature_key)) && 
            (f.is_enabled === 1 || f.is_enabled === true)
          );
        };

        const hasPerm = (k) => {
          if (!k || newIsSuperAdmin) return true;
          if (Array.isArray(perms)) return perms.includes(k) || perms.includes('*');
          if (perms && (perms[k] || perms['*'])) return true;
          if (k.includes('.')) {
            const [m, a] = k.split('.');
            const map = { view: 'read', edit: 'update', delete: 'delete', manage: 'update' };
            const col = map[a] || a;
            return Boolean(perms && (perms[`${m}:${col}`] || perms[`${m}:${a}`]));
          } else if (k.includes(':')) {
            const [m, a] = k.split(':');
            const map = { read: 'view', update: 'edit', delete: 'delete' };
            const dot = map[a] || a;
            return Boolean(perms && (perms[`${m}.${dot}`] || perms[`${m}.${a}`]));
          }
          return false;
        };

        const currentPath = window.location.pathname;
        const isCurrentAccessible = checkRouteAccess(currentPath, isModEnabled, hasPerm, newIsSuperAdmin, newGroup, { demoPages: Boolean(configRes.data.demo?.pages) });

        if (!isCurrentAccessible || currentPath === '/') {
          const primaryRoute = getPrimaryAccessibleRoute(isModEnabled, hasPerm, newIsSuperAdmin, newGroup, { dashboardReady: Boolean(configRes.data.demo?.dashboard), demoPages: Boolean(configRes.data.demo?.pages) });
          navigate(primaryRoute, { replace: true });
        }
      }
    } catch (err) {
      console.error('Failed to load edition config', err);
    } finally {
      setLoading(false);
    }
  }, [navigate, refreshProfile]);

  // exact: only this module, without its aliases (Communications needs comms itself, not chat)
  const isFeatureEnabled = useCallback((key, exact = false) => {
    if (!key) return true;
    if (currentFestival && (currentFestival.saas_enabled === 0 || currentFestival.saas_enabled === false)) {
      return false;
    }
    const aliases = {
      'review_dashboard': ['submissions', 'review_dashboard'],
      'team_management': ['team', 'team_management'],
      'edition_settings': ['settings', 'edition_settings'],
      'calendar': ['tasks', 'schedule', 'calendar'],
      'payments': ['payouts', 'payments'],
      'team': ['team', 'team_management'],
      'settings': ['settings', 'edition_settings'],
      'schedule': ['tasks', 'schedule', 'calendar'],
      'payouts': ['payouts', 'payments'],
      'chat': ['chat', 'comms'],
      'comms': ['comms', 'chat']
    };
    const targetKeys = exact ? [key] : (aliases[key] || [key]);
    return features.some(f => 
      (targetKeys.includes(f.module_key) || targetKeys.includes(f.feature_key)) && 
      (f.is_enabled === 1 || f.is_enabled === true)
    );
  }, [features, currentFestival]);

  const isModuleEnabled = isFeatureEnabled;

  const hasPermission = useCallback((permissionKey) => {
    if (!permissionKey) return true;
    if (isSuperAdmin) return true;

    const checkKey = (k) => {
      if (Array.isArray(userPermissions)) return userPermissions.includes(k);
      return Boolean(userPermissions && userPermissions[k]);
    };

    if (checkKey('*') || checkKey(permissionKey)) return true;

    // Check alias between dot-notation and colon-notation
    if (permissionKey.includes('.')) {
      const [mod, act] = permissionKey.split('.');
      const actionMap = { view: 'read', edit: 'update', delete: 'delete', manage: 'update' };
      const colonAction = actionMap[act] || act;
      if (checkKey(`${mod}:${colonAction}`) || checkKey(`${mod}:${act}`)) return true;
    } else if (permissionKey.includes(':')) {
      const [mod, act] = permissionKey.split(':');
      const actionMap = { read: 'view', update: 'edit', delete: 'delete' };
      const dotAction = actionMap[act] || act;
      if (checkKey(`${mod}.${dotAction}`) || checkKey(`${mod}.${act}`)) return true;
    }

    return false;
  }, [userPermissions, isSuperAdmin]);

  const getScope = useCallback((permissionKey) => {
    return 'all';
  }, []);

  const getEnabledFeatures = useCallback(() => {
    return features.filter(f => f.is_enabled === 1 || f.is_enabled === true);
  }, [features]);

  const getEnabledModules = getEnabledFeatures;

  const refreshConfig = useCallback(async () => {
    if (currentFestival) {
      await selectFestival(currentFestival);
    }
  }, [currentFestival, selectFestival]);

  const value = {
    // Edition terminology
    editions: festivals,
    currentEdition: currentFestival,
    isSaasEnabled: currentFestival ? (currentFestival.saas_enabled === 1 || currentFestival.saas_enabled === true) : true,
    modules: features,
    isModuleEnabled,
    getEnabledModules,
    getScope,
    isSuperAdmin,
    // Festival terminology (backwards compat)
    festivals,
    currentFestival,
    features,
    demo,
    userPermissions,
    currentUserGroup,
    loading,
    selectFestival,
    selectEdition: selectFestival,
    isFeatureEnabled,
    hasPermission,
    getEnabledFeatures,
    refreshConfig,
    loadFestivals,
    isFestivalModalOpen,
    openFestivalModal,
    closeFestivalModal,
  };

  return (
    <FestivalContext.Provider value={value}>
      {children}
      <FestivalSelectionModal
        isOpen={isFestivalModalOpen}
        onClose={closeFestivalModal}
        festivals={festivals}
        currentFestival={sessionStorage.getItem('fc_festival_selected') === '1' ? currentFestival : null}
        onSelectFestival={(fest) => selectFestival(fest, true)}
        user={user}
      />
    </FestivalContext.Provider>
  );
}
