'use strict';

const express = require('express');
const adminController = require('../controllers/adminController');
const { requireAdmin } = require('../middlewares/auth');
const { verifyCsrf } = require('../middlewares/csrf');
const { loginLimiter } = require('../middlewares/rateLimit');

const router = express.Router();

router.use((req, res, next) => {
  res.set('Cache-Control', 'no-store, private');
  res.set('Pragma', 'no-cache');
  next();
});

router.get('/', adminController.dashboard);
router.get('/login', adminController.loginPage);
router.post('/login', loginLimiter, verifyCsrf, adminController.login);
router.post('/logout', requireAdmin, verifyCsrf, adminController.logout);
router.post('/etudiants', requireAdmin, verifyCsrf, adminController.createStudent);
router.post('/etudiants/:id/modifier', requireAdmin, verifyCsrf, adminController.updateStudentDetails);
router.post('/etudiants/:id/reinitialiser-mot-de-passe', requireAdmin, verifyCsrf, adminController.resetStudentPasswordToMatricule);
router.post('/etudiants/:id/activation', requireAdmin, verifyCsrf, adminController.toggleStudent);
router.post('/etudiants/:id/suppression', requireAdmin, verifyCsrf, adminController.deleteStudent);

module.exports = router;
