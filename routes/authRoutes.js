'use strict';

const express = require('express');
const authController = require('../controllers/authController');
const { webhookLimiter, portalIpLimiter, portalMatriculeLimiter } = require('../middlewares/rateLimit');

const router = express.Router();
router.post('/auth', webhookLimiter, portalIpLimiter, portalMatriculeLimiter, authController.authenticate);

module.exports = router;
