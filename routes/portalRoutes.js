'use strict';

const express = require('express');
const portalController = require('../controllers/portalController');

const router = express.Router();
router.get(['/', '/guest/s/:siteId'], portalController.renderPortal);

module.exports = router;
