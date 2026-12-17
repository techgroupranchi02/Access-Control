/**
 * SaaS Admin Controller (Freecomers_admin)
 * 
 * Provides platform-level administration for Freecomers Super Admin:
 * - List all festivals with SaaS enablement status
 * - Toggle SaaS access (is_saas / saas_enabled)
 * - Fetch full hierarchical architecture tree for a festival edition:
 *     [ Festival Edition ] -> [ Modules ] -> [ Routes & Scoped Permissions ] -> [ Group Access Matrix ]
 * - Toggle module provisioning for an edition (events_modules)
 * - Update Group Access Matrix (module_groups_permissions)
 * - Set seat limits (event_user_limits) and assign primary festival admin
 */

const jwt = require('jsonwebtoken');
const { query, getConnection } = require('../../config/database');
const env = require('../../config/environment');

/**
 * GET /api/admin/saas/festivals
 * List festivals with SaaS status, edition info, and active module counts.
 */
async function listFestivals(req, res) {
  try {
    const search = req.query.search ? req.query.search.trim() : '';

    let sql = `
      SELECT 
        e.event_id,
        e.name,
        e.edition,
        COALESCE(e.slug, CONCAT('fest-', e.event_id)) as slug,
        e.description,
        e.event_type,
        COALESCE(e.is_saas, 0) as is_saas,
        COALESCE(e.saas_enabled, 0) as saas_enabled,
        e.created_at,
        ff.film_festival_id,
        ff.film_festival_logo,
        ff.film_festival_banner,
        COALESCE(i.name, o.name, u.email, 'Freecomers Platform') as owner_name,
        u.email as owner_email,
        (SELECT COUNT(*) FROM events_modules em WHERE em.event_id = e.event_id) as active_modules_count,
        (SELECT eul.max_users FROM event_user_limits eul WHERE eul.event_id = e.event_id LIMIT 1) as max_users
      FROM events e
      LEFT JOIN film_festivals ff ON ff.event_id = e.event_id
      LEFT JOIN users u ON u.id = e.user_id
      LEFT JOIN individuals i ON i.user_id = u.id
      LEFT JOIN organizations o ON o.user_id = u.id
      WHERE e.is_deleted = 0
    `;
    const params = [];

    if (search) {
      sql += ` AND (e.name LIKE ? OR e.slug LIKE ?)`;
      params.push(`%${search}%`, `%${search}%`);
      sql += ` ORDER BY (e.saas_enabled = 1 OR e.is_saas = 1) DESC, e.name ASC LIMIT 50`;
    } else {
      // By default: ONLY show enabled festivals
      sql += ` AND (e.saas_enabled = 1 OR e.is_saas = 1) ORDER BY e.name ASC`;
    }

    const festivals = await query(sql, params);

    res.json({
      success: true,
      count: festivals.length,
      festivals: festivals.map(f => ({
        ...f,
        is_saas: Boolean(f.is_saas || f.saas_enabled),
        saas_enabled: Boolean(f.saas_enabled || f.is_saas),
        max_users: f.max_users || 25,
        active_modules_count: Number(f.active_modules_count || 0)
      }))
    });
  } catch (error) {
    console.error('[SaaSAdmin] listFestivals error:', error);
    res.status(500).json({ error: 'Failed to retrieve festivals.' });
  }
}

/**
 * PUT /api/admin/saas/festivals/:eventId/toggle-saas
 * Enable or disable SaaS for a festival.
 */
async function toggleFestivalSaaS(req, res) {
  try {
    const eventId = parseInt(req.params.eventId, 10);
    const { isEnabled } = req.body;

    const saasVal = isEnabled ? 1 : 0;
    await query(`
      UPDATE events 
      SET is_saas = ?, saas_enabled = ?
      WHERE event_id = ?
    `, [saasVal, saasVal, eventId]);

    // When enabling SaaS, ensure core modules are provisioned for this festival
    if (isEnabled) {
      const coreModules = await query("SELECT id FROM modules WHERE type = 'core'");
      for (const mod of coreModules) {
        await query('INSERT IGNORE INTO events_modules (event_id, module_id) VALUES (?, ?)', [eventId, mod.id]);
      }
    }

    res.json({
      success: true,
      message: `Festival SaaS ${isEnabled ? 'enabled' : 'disabled'} successfully.`,
      eventId,
      isEnabled: Boolean(isEnabled)
    });
  } catch (error) {
    console.error('[SaaSAdmin] toggleFestivalSaaS error:', error);
    res.status(500).json({ error: 'Failed to update festival SaaS status.' });
  }
}

/**
 * GET /api/admin/saas/festivals/:eventId/architecture
 * Retrieve full hierarchical tree:
 * [ Festival Edition ] -> [ Modules ] -> [ Routes & Scoped Permissions ] -> [ Group Access Matrix ]
 */
async function getFestivalArchitecture(req, res) {
  try {
    const eventId = parseInt(req.params.eventId, 10);

    // 1. Fetch Festival Edition details
    const events = await query(`
      SELECT 
        e.event_id, 
        e.name, 
        e.edition,
        COALESCE(e.slug, CONCAT('fest-', e.event_id)) as slug,
        COALESCE(e.is_saas, 0) as is_saas,
        COALESCE(e.saas_enabled, 0) as saas_enabled
      FROM events e 
      WHERE e.event_id = ?
    `, [eventId]);

    if (events.length === 0) {
      return res.status(404).json({ error: 'Festival event not found.' });
    }

    const event = events[0];

    // Seat limits
    const limitRows = await query('SELECT max_users FROM event_user_limits WHERE event_id = ? LIMIT 1', [eventId]);
    const maxUsers = limitRows.length > 0 ? limitRows[0].max_users : 25;

    // 2. Fetch canonical active groups (Admin, Jury, Volunteer)
    const rawGroups = await query('SELECT id, group_key, label, description FROM `groups` ORDER BY id ASC');
    const standardKeysOrder = ['admin', 'jury', 'volunteer'];
    const groups = [];
    
    // Sort / normalize groups to match canonical 3-role architecture
    for (const key of standardKeysOrder) {
      const g = rawGroups.find(r => r.group_key === key || (key === 'jury' && r.group_key === 'judge'));
      if (g) {
        groups.push({
          id: g.id,
          key: g.group_key === 'judge' ? 'jury' : g.group_key,
          label: g.group_key === 'admin' ? 'Admin' :
                 (g.group_key === 'jury' || g.group_key === 'judge') ? 'Jury' :
                 g.group_key === 'volunteer' ? 'Volunteer' : g.label
        });
      }
    }

    // 3. Fetch all modules and active status in events_modules
    const allModules = await query(`
      SELECT 
        m.id, 
        m.module_key, 
        m.type, 
        m.label, 
        m.description, 
        m.route, 
        m.icon, 
        m.display_order,
        CASE WHEN em.id IS NOT NULL THEN 1 ELSE 0 END as is_enabled
      FROM modules m
      LEFT JOIN events_modules em ON em.module_id = m.id AND em.event_id = ?
      ORDER BY m.display_order ASC, m.id ASC
    `, [eventId]);

    // 4. Fetch all pages/routes with labels
    const allPages = await query('SELECT id, module_id, page_key, COALESCE(label, page_key) as label, route FROM pages ORDER BY display_order ASC, id ASC');
    const pagesByModule = {};
    const detailedPagesByModule = {};
    for (const p of allPages) {
      if (!pagesByModule[p.module_id]) pagesByModule[p.module_id] = [];
      if (!detailedPagesByModule[p.module_id]) detailedPagesByModule[p.module_id] = [];
      pagesByModule[p.module_id].push(p.route);
      detailedPagesByModule[p.module_id].push({
        id: p.id,
        pageKey: p.page_key,
        label: p.label,
        route: p.route
      });
    }

    // 5. Fetch all permissions scoped to modules
    const allPermissions = await query(`
      SELECT id, permission_key, label, description, module_id 
      FROM permissions 
      ORDER BY id ASC
    `);
    const permsByModule = {};
    for (const p of allPermissions) {
      const mId = p.module_id || 0;
      if (!permsByModule[mId]) permsByModule[mId] = [];
      const shortKey = p.permission_key.includes(':') ? p.permission_key.split(':')[1] : 
                       p.permission_key.includes('.') ? p.permission_key.split('.')[1] : p.permission_key;
      permsByModule[mId].push({
        id: p.id,
        key: p.permission_key,
        short_key: shortKey,
        shortKey: shortKey,
        fullKey: p.permission_key,
        label: p.label || shortKey
      });
    }

    // 6. Fetch Group Access Matrix (module_groups_permissions)
    const mgpRows = await query(`
      SELECT 
        mg.module_id, 
        mg.group_id, 
        g.group_key, 
        p.id as permission_id, 
        p.permission_key,
        mgp.scope_key
      FROM module_groups mg
      JOIN \`groups\` g ON g.id = mg.group_id
      JOIN module_groups_permissions mgp ON mgp.module_group_id = mg.id
      JOIN permissions p ON p.id = mgp.permission_id
    `);

    const matrixLookup = {};
    const matrixScopes = {};
    for (const row of mgpRows) {
      const key = `${row.module_id}_${row.group_key}`;
      if (!matrixLookup[key]) matrixLookup[key] = new Set();
      if (!matrixScopes[key]) matrixScopes[key] = {};
      const shortKey = row.permission_key.includes(':') ? row.permission_key.split(':')[1] : 
                       row.permission_key.includes('.') ? row.permission_key.split('.')[1] : row.permission_key;
      matrixLookup[key].add(row.permission_key);
      matrixLookup[key].add(shortKey);
      matrixScopes[key][row.permission_key] = row.scope_key || 'all';
      matrixScopes[key][shortKey] = row.scope_key || 'all';
    }

    // Assemble the complete tree
    // How many festivals have each module, and which add-ons are switched on festival by festival (migration 043)
    const rollout = await moduleRolloutInfo();

    const moduleTree = allModules.map(m => {
      const routes = pagesByModule[m.id] || [m.route];
      const pages = detailedPagesByModule[m.id] || routes.map(r => ({ label: r, route: r }));
      const scopedPerms = permsByModule[m.id] || [];

      // Group Access Matrix for this module
      const groupAccessMatrix = {};
      const groupAccessMatrixScopes = {};
      for (const grp of groups) {
        // Administrator always has full access or whatever is mapped
        const enabledKeys = matrixLookup[`${m.id}_${grp.key}`] || new Set();
        groupAccessMatrix[grp.key] = Array.from(enabledKeys);
        groupAccessMatrixScopes[grp.key] = matrixScopes[`${m.id}_${grp.key}`] || {};
      }

      // If Administrator has no explicit entries, grant all scoped permissions by default
      if (groupAccessMatrix['admin'] && groupAccessMatrix['admin'].length === 0 && scopedPerms.length > 0) {
        groupAccessMatrix['admin'] = scopedPerms.map(p => p.key);
      }

      return {
        id: m.id,
        moduleKey: m.module_key,
        label: m.label,
        type: m.type, // 'core' | 'addon' | 'custom'
        description: m.description,
        route: m.route,
        icon: m.icon,
        isEnabled: Boolean(m.is_enabled),
        forEveryone: !rollout.limited.has(m.id),
        enabledFestivalCount: rollout.counts.get(m.id) || 0,
        festivalCount: rollout.festivalCount,
        routes,
        pages,
        scopedPermissions: scopedPerms,
        groupAccessMatrix,
        groupAccessMatrixScopes
      };
    });

    res.json({
      success: true,
      edition: {
        eventId: event.event_id,
        name: event.name,
        edition: event.edition,
        slug: event.slug,
        isSaaS: Boolean(event.is_saas),
        saasEnabled: Boolean(event.saas_enabled),
        maxUsers,
        portalUrl: `${env.frontendUrl || 'https://ffestiplus.autovertest.com'}/?eventId=${event.event_id}`
      },
      groups,
      modules: moduleTree
    });
  } catch (error) {
    console.error('[SaaSAdmin] getFestivalArchitecture error:', error);
    res.status(500).json({ error: 'Failed to retrieve festival architecture.' });
  }
}

/**
 * POST /api/admin/saas/festivals/:eventId/modules/:moduleId/toggle
 * Enable or disable a module for a festival edition.
 */
async function toggleFestivalModule(req, res) {
  try {
    const eventId = parseInt(req.params.eventId, 10);
    const moduleId = parseInt(req.params.moduleId, 10);
    const { isEnabled } = req.body;

    if (isEnabled) {
      await query('INSERT IGNORE INTO events_modules (event_id, module_id) VALUES (?, ?)', [eventId, moduleId]);
    } else {
      // Core modules are on for every festival and can't be switched off.
      const mod = await query('SELECT type, label FROM modules WHERE id = ? LIMIT 1', [moduleId]);
      if (mod[0]?.type === 'core') {
        return res.status(400).json({ error: `${mod[0].label} is a core module and can't be switched off.` });
      }
      await query('DELETE FROM events_modules WHERE event_id = ? AND module_id = ?', [eventId, moduleId]);
    }

    res.json({
      success: true,
      message: `Module ${isEnabled ? 'enabled' : 'disabled'} for festival edition.`,
      eventId,
      moduleId,
      isEnabled: Boolean(isEnabled)
    });
  } catch (error) {
    console.error('[SaaSAdmin] toggleFestivalModule error:', error);
    res.status(500).json({ error: 'Failed to toggle festival module.' });
  }
}

/**
 * PUT /api/admin/saas/festivals/:eventId/modules/:moduleId/matrix
 * Update Group Access Matrix permissions for a group on a module.
 */
async function updateGroupPermissionMatrix(req, res) {
  try {
    const eventId = parseInt(req.params.eventId, 10);
    const moduleId = parseInt(req.params.moduleId, 10);
    const { groupKey, permissionShortKeys = [], scopeMap = {}, scopeKey = 'all' } = req.body;

    // Find group
    const groups = await query('SELECT id FROM `groups` WHERE group_key = ? LIMIT 1', [groupKey]);
    if (groups.length === 0) return res.status(404).json({ error: 'Group not found.' });
    const groupId = groups[0].id;

    // Find or create module_group
    let mgRows = await query('SELECT id FROM module_groups WHERE group_id = ? AND module_id = ? LIMIT 1', [groupId, moduleId]);
    let mgId;
    if (mgRows.length === 0) {
      const res = await query('INSERT INTO module_groups (group_id, module_id, name) VALUES (?, ?, ?)', [groupId, moduleId, `${groupKey} - module ${moduleId}`]);
      mgId = res.insertId;
    } else {
      mgId = mgRows[0].id;
    }

    // Find permission IDs for this module matching the short keys
    const allPerms = await query('SELECT id, permission_key FROM permissions WHERE module_id = ?', [moduleId]);
    const targetPerms = [];

    for (const p of allPerms) {
      const shortKey = p.permission_key.includes(':') ? p.permission_key.split(':')[1] : 
                       p.permission_key.includes('.') ? p.permission_key.split('.')[1] : p.permission_key;
      if (permissionShortKeys.includes(shortKey) || permissionShortKeys.includes(p.permission_key)) {
        targetPerms.push({ id: p.id, key: p.permission_key, shortKey });
      }
    }

    // Clear existing permissions for this module_group and insert target ones
    await query('DELETE FROM module_groups_permissions WHERE module_group_id = ?', [mgId]);

    for (const p of targetPerms) {
      const sKey = scopeMap[p.key] || scopeMap[p.shortKey] || scopeKey;
      await query('INSERT INTO module_groups_permissions (module_group_id, permission_id, scope_key) VALUES (?, ?, ?)', [mgId, p.id, sKey]);
    }

    res.json({
      success: true,
      message: 'Group access matrix updated successfully.',
      moduleId,
      groupKey,
      grantedPermissionsCount: targetPermIds.length
    });
  } catch (error) {
    console.error('[SaaSAdmin] updateGroupPermissionMatrix error:', error);
    res.status(500).json({ error: 'Failed to update group access matrix.' });
  }
}

/**
 * PUT /api/admin/saas/festivals/:eventId/settings
 * Update seat allocation limits (max_users).
 */
async function updateFestivalSettings(req, res) {
  try {
    const eventId = parseInt(req.params.eventId, 10);
    const { maxUsers, edition } = req.body;

    if (maxUsers) {
      const mgRows = await query('SELECT id FROM module_groups LIMIT 1');
      const mgId = mgRows.length > 0 ? mgRows[0].id : 1;
      await query(`
        INSERT INTO event_user_limits (event_id, module_group_id, max_users)
        VALUES (?, ?, ?)
        ON DUPLICATE KEY UPDATE max_users = VALUES(max_users)
      `, [eventId, mgId, parseInt(maxUsers, 10)]);
    }

    if (edition) {
      await query('UPDATE events SET edition = ? WHERE event_id = ?', [edition.trim(), eventId]);
    }

    res.json({
      success: true,
      message: 'Festival settings updated successfully.',
      eventId,
      maxUsers,
      edition
    });
  } catch (error) {
    console.error('[SaaSAdmin] updateFestivalSettings error:', error);
    res.status(500).json({ error: 'Failed to update festival settings.' });
  }
}

/**
 * POST /api/admin/saas/festivals/:eventId/launch-token
 * Generates an Admin SSO launch token so Freecomers platform administrators
 * can launch and manage any festival portal directly as Platform SuperAdmin.
 */
async function generateLaunchToken(req, res) {
  try {
    const eventId = parseInt(req.params.eventId, 10);
    if (!eventId || isNaN(eventId)) {
      return res.status(400).json({ error: 'Valid eventId is required' });
    }

    const events = await query(
      'SELECT event_id, name, saas_enabled, is_saas FROM events WHERE event_id = ? AND is_deleted = 0',
      [eventId]
    );

    if (events.length === 0) {
      return res.status(404).json({ error: 'Festival event not found' });
    }

    // Identity of the requesting Freecomers admin (verified by requireFreecomersAdmin);
    // falls back to the first admin row if the token carried no usable `sub`.
    const requesterId = req.freecomersAdmin && req.freecomersAdmin.id;
    let adminRows = requesterId
      ? await query('SELECT id, name, email FROM admins WHERE id = ? LIMIT 1', [requesterId])
      : [];
    if (adminRows.length === 0) {
      adminRows = await query('SELECT id, name, email FROM admins ORDER BY id ASC LIMIT 1');
    }
    if (adminRows.length === 0) {
      // Never sign as a made-up admin (fixed id and email; ADR 0007): the token must name a real admins row
      return res.status(403).json({ error: 'No Freecomers admin account found to sign in as.' });
    }
    const adminUser = adminRows[0];

    // Sign launch JWT with role: admin, isSuperAdmin: true, targetFestivalId: eventId
    const token = jwt.sign(
      {
        id: adminUser.id,
        email: adminUser.email,
        name: adminUser.name || 'Platform Administrator',
        role: 'admin',
        isSuperAdmin: true,
        targetFestivalId: eventId,
      },
      env.jwtSecret,
      {
        algorithm: 'HS256',
        expiresIn: '24h',
      }
    );

    const baseUrl = (env.frontendUrl || 'https://ffestiplus.autovertest.com').replace(/\/$/, '');
    const launchUrl = `${baseUrl}/login?token=${token}&festival=${eventId}`;

    return res.json({
      success: true,
      token,
      eventId,
      launchUrl,
    });
  } catch (error) {
    console.error('[generateLaunchToken] Error:', error);
    return res.status(500).json({ error: 'Failed to generate festival launch token' });
  }
}

// SaaS festivals: the ones a module "for every festival" goes to (same rule as the spec sync)
const SAAS_FESTIVALS = 'SELECT event_id FROM events WHERE saas_enabled = 1 OR is_saas = 1';

/** Per module: how many festivals have it; which add-ons aren't given to every festival; how many SaaS festivals. */
async function moduleRolloutInfo() {
  const [counts, limited, [total]] = await Promise.all([
    query('SELECT module_id, COUNT(*) AS n FROM events_modules GROUP BY module_id'),
    query('SELECT module_id FROM module_rollouts WHERE for_everyone = 0').catch(() => []), // table from migration 043
    query(`SELECT COUNT(*) AS n FROM (${SAAS_FESTIVALS}) f`),
  ]);
  return {
    counts: new Map(counts.map((r) => [r.module_id, Number(r.n)])),
    limited: new Set(limited.map((r) => r.module_id)),
    festivalCount: Number(total?.n || 0),
  };
}

/**
 * PUT /api/admin/saas/modules/:moduleId/rollout  { forEveryone: true | false }
 * An add-on module for every SaaS festival at once (true: switched on for each, and new festivals get it), or for
 * none (false: switched off for each; the list is kept in module_rollout_backup, and festivals are then switched on
 * one by one with the festival's own module switch). Core modules are always on and are refused.
 */
async function setModuleRollout(req, res) {
  const moduleId = parseInt(req.params.moduleId, 10);
  const forEveryone = req.body?.forEveryone;
  if (!moduleId || typeof forEveryone !== 'boolean') return res.status(400).json({ error: 'Say whether the module is for every festival (forEveryone: true or false).' });
  let conn;
  try {
    const [mod] = await query('SELECT id, type, label FROM modules WHERE id = ? LIMIT 1', [moduleId]);
    if (!mod) return res.status(404).json({ error: 'Module not found.' });
    if (mod.type === 'core') return res.status(400).json({ error: `${mod.label} is a core module: every festival always has it.` });
    const adminId = req.freecomersAdmin?.id || null;
    conn = await getConnection();
    await conn.beginTransaction();
    let changed;
    if (forEveryone) {
      [changed] = await conn.query(`INSERT IGNORE INTO events_modules (event_id, module_id) SELECT f.event_id, ? FROM (${SAAS_FESTIVALS}) f`, [moduleId]);
    } else {
      await conn.query('INSERT IGNORE INTO module_rollout_backup (module_id, event_id) SELECT module_id, event_id FROM events_modules WHERE module_id = ?', [moduleId]);
      [changed] = await conn.query('DELETE FROM events_modules WHERE module_id = ?', [moduleId]);
    }
    await conn.query(
      `INSERT INTO module_rollouts (module_id, for_everyone, updated_by_admin_id) VALUES (?, ?, ?)
       ON DUPLICATE KEY UPDATE for_everyone = VALUES(for_everyone), updated_by_admin_id = VALUES(updated_by_admin_id)`,
      [moduleId, forEveryone ? 1 : 0, adminId]
    );
    await conn.commit();
    console.log(`[SaaSAdmin] ${mod.label} switched ${forEveryone ? 'on' : 'off'} for every festival by admin ${adminId ?? 'unknown'} (${changed.affectedRows} festivals changed)`);
    const info = await moduleRolloutInfo();
    res.json({
      success: true,
      moduleId,
      forEveryone,
      changed: changed.affectedRows,
      enabledFestivalCount: info.counts.get(moduleId) || 0,
      festivalCount: info.festivalCount,
    });
  } catch (error) {
    if (conn) await conn.rollback().catch(() => {});
    console.error('[SaaSAdmin] setModuleRollout error:', error.message);
    res.status(500).json({ error: 'Could not change the module for every festival.' });
  } finally {
    if (conn) conn.release();
  }
}

module.exports = {
  listFestivals,
  toggleFestivalSaaS,
  getFestivalArchitecture,
  toggleFestivalModule,
  updateGroupPermissionMatrix,
  updateFestivalSettings,
  generateLaunchToken,
  setModuleRollout,
};
