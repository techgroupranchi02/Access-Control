/**
 * SaaS Admin Routes (Freecomers_admin)
 * 
 * Exposes endpoints for managing festival SaaS access, module provisioning,
 * and the Group Access Matrix.
 */

const express = require('express');
const router = express.Router();
const saasAdminController = require('../controllers/saasAdmin.controller');
const { requireFreecomersAdmin } = require('../middleware/freecomersAdmin.middleware');

// All SaaS console routes require a Freecomers admin JWT verified by Laravel (docs/adr/0002)
router.use(requireFreecomersAdmin);

// Festival List & SaaS Toggle
router.get('/festivals', saasAdminController.listFestivals);
router.put('/festivals/:eventId/toggle-saas', saasAdminController.toggleFestivalSaaS);

// Full Hierarchical Architecture Tree
// [ Festival Edition ] -> [ Modules ] -> [ Routes & Scoped Permissions ] -> [ Group Access Matrix ]
router.get('/festivals/:eventId/architecture', saasAdminController.getFestivalArchitecture);

// Module Provisioning (events_modules)
router.post('/festivals/:eventId/modules/:moduleId/toggle', saasAdminController.toggleFestivalModule);

// An add-on module for every festival at once, or for none (switched on festival by festival); migration 043
router.put('/modules/:moduleId/rollout', saasAdminController.setModuleRollout);

// Group Access Matrix Configuration (module_groups_permissions)
router.put('/festivals/:eventId/modules/:moduleId/matrix', saasAdminController.updateGroupPermissionMatrix);

// Settings (Seat limits & edition metadata)
router.put('/festivals/:eventId/settings', saasAdminController.updateFestivalSettings);

// Admin SSO Launch Token to launch festival portal
// POST only: a GET would let tokens be minted from plain links and leak into logs/history
router.post('/festivals/:eventId/launch-token', saasAdminController.generateLaunchToken);

module.exports = router;
