import { Router } from 'express';
import { sequelize } from '../db/models.js';
import { getNetworkController } from '../network/index.js';
import authRoutes from './auth/auth.routes.js';
import dashboardRoutes from './dashboard/dashboard.routes.js';
import financeRoutes from './finance/finance.routes.js';
import networkRoutes from './network/network.routes.js';
import notificationRoutes from './notifications/notifications.routes.js';
import paymentRoutes from './payments/payments.routes.js';
import planRoutes from './plans/plans.routes.js';
import portalRoutes from './portal/portal.routes.js';
import subscriptionRoutes from './subscriptions/subscriptions.routes.js';
import tenantRoutes from './tenants/tenants.routes.js';

const router = Router();

/** Liveness + DB readiness, for Docker healthchecks and uptime monitors. No auth, no secrets. */
router.get('/health', async (_req, res) => {
  let db = 'ok';
  try {
    await sequelize.query('SELECT 1');
  } catch {
    db = 'down';
  }
  res.status(db === 'ok' ? 200 : 503).json({ status: db === 'ok' ? 'ok' : 'degraded', db, networkMode: getNetworkController().mode });
});

router.use('/auth', authRoutes);
router.use('/dashboard', dashboardRoutes);
router.use('/tenants', tenantRoutes);
router.use('/plans', planRoutes);
router.use('/payments', paymentRoutes);
router.use('/subscriptions', subscriptionRoutes);
router.use('/network', networkRoutes);
router.use('/notifications', notificationRoutes);
router.use('/finance', financeRoutes);
router.use('/portal', portalRoutes); // tenant self-service (tenant tokens only)

export default router;
